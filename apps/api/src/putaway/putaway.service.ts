import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LocationType, MovementType, Prisma, TaskStatus, TaskType } from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CompleteInput } from './putaway.schema.js';

export type TaskQuery = {
  status?: string;
  search?: string;
  page?: string;
  pageSize?: string;
};

type Uncovered = { location_id: string; item_id: string; lot: string; uncovered: number };

const taskSelect = {
  id: true,
  number: true,
  status: true,
  plannedQuantity: true,
  quantity: true,
  lot: true,
  createdAt: true,
  completedAt: true,
  item: { select: { sku: true, name: true, baseUom: true } },
  fromLocation: { select: { code: true } },
  suggestedLocation: { select: { code: true } },
  completedLocation: { select: { code: true } },
  completedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.TaskSelect;

function fail(field: string, message: string): never {
  throw new BadRequestException({ message: 'Validation failed', errors: { [field]: [message] } });
}

@Injectable()
export class PutawayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  /** Stock on receiving docks that no open putaway task covers yet. */
  private uncovered(db: Prisma.TransactionClient, tenantId: string) {
    return db.$queryRaw<Uncovered[]>`
      SELECT b.location_id, b.item_id, b.lot, (b.quantity - COALESCE(t.qty, 0))::int AS uncovered
      FROM inventory_balances b
      JOIN locations l ON l.id = b.location_id AND l.type = 'RECEIVING_DOCK'
      LEFT JOIN (
        SELECT from_location_id, item_id, lot, SUM(quantity)::int AS qty
        FROM tasks
        WHERE tenant_id = ${tenantId}::uuid AND type = 'PUTAWAY' AND status = 'OPEN'
        GROUP BY from_location_id, item_id, lot
      ) t ON t.from_location_id = b.location_id AND t.item_id = b.item_id AND t.lot = b.lot
      WHERE b.tenant_id = ${tenantId}::uuid
        AND b.status = 'AVAILABLE'
        AND b.quantity - COALESCE(t.qty, 0) > 0
      ORDER BY l.code, b.item_id, b.lot`;
  }

  async list(tenantId: string, query: TaskQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 50));
    const filter = query.status === 'done' || query.status === 'all' ? query.status : 'open';
    const statuses =
      filter === 'open'
        ? [TaskStatus.OPEN]
        : filter === 'done'
          ? [TaskStatus.DONE]
          : [TaskStatus.OPEN, TaskStatus.DONE, TaskStatus.CANCELLED];
    const search = query.search?.trim();

    const where: Prisma.TaskWhereInput = {
      tenantId,
      type: TaskType.PUTAWAY,
      status: { in: statuses },
      ...(search
        ? {
            OR: [
              { item: { sku: { contains: search, mode: 'insensitive' } } },
              { item: { name: { contains: search, mode: 'insensitive' } } },
              { fromLocation: { code: { contains: search, mode: 'insensitive' } } },
              { suggestedLocation: { code: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        orderBy: { number: filter === 'open' ? 'asc' : 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: taskSelect,
      }),
      this.prisma.task.count({ where }),
    ]);

    return { data: rows, total, page, pageSize };
  }

  async summary(tenantId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [open, doneToday, rows] = await Promise.all([
      this.prisma.task.aggregate({
        where: { tenantId, type: TaskType.PUTAWAY, status: TaskStatus.OPEN },
        _count: true,
        _sum: { quantity: true },
      }),
      this.prisma.task.count({
        where: {
          tenantId,
          type: TaskType.PUTAWAY,
          status: TaskStatus.DONE,
          completedAt: { gte: startOfDay },
        },
      }),
      this.uncovered(this.prisma, tenantId),
    ]);

    return {
      open: open._count,
      openUnits: open._sum.quantity ?? 0,
      waiting: rows.reduce((n, r) => n + r.uncovered, 0),
      doneToday,
    };
  }

  async generate(tenantId: string) {
    return this.prisma.$transaction(async (tx) => {
      // Generation runs one at a time per company, so clicking twice cannot create duplicates.
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

      const rows = await this.uncovered(tx, tenantId);
      if (rows.length === 0) return { created: 0 };

      const storage = await tx.location.findMany({
        where: { tenantId, type: LocationType.RESERVE, isActive: true },
        orderBy: { code: 'asc' },
        select: { id: true, warehouseId: true },
      });
      const storageIds = storage.map((s) => s.id);

      // What each storage location holds, counting spots already promised to open tasks.
      const occupancy = new Map<string, { items: Set<string>; lots: Set<string> }>();
      const mark = (locationId: string, itemId: string, lot: string) => {
        const o = occupancy.get(locationId) ?? { items: new Set<string>(), lots: new Set<string>() };
        o.items.add(itemId);
        o.lots.add(`${itemId}|${lot}`);
        occupancy.set(locationId, o);
      };

      const held = await tx.inventoryBalance.findMany({
        where: { tenantId, quantity: { gt: 0 }, locationId: { in: storageIds } },
        select: { locationId: true, itemId: true, lot: true },
      });
      for (const h of held) mark(h.locationId, h.itemId, h.lot);

      const promised = await tx.task.findMany({
        where: {
          tenantId,
          type: TaskType.PUTAWAY,
          status: TaskStatus.OPEN,
          suggestedLocationId: { not: null },
        },
        select: { suggestedLocationId: true, itemId: true, lot: true },
      });
      for (const t of promised) mark(t.suggestedLocationId!, t.itemId, t.lot);

      const dockIds = [...new Set(rows.map((r) => r.location_id))];
      const docks = await tx.location.findMany({
        where: { id: { in: dockIds } },
        select: { id: true, warehouseId: true },
      });
      const warehouseOf = new Map(docks.map((d) => [d.id, d.warehouseId]));

      let created = 0;
      for (const r of rows) {
        const pool = storage.filter((s) => s.warehouseId === warehouseOf.get(r.location_id));
        const chosen =
          pool.find((s) => occupancy.get(s.id)?.lots.has(`${r.item_id}|${r.lot}`)) ??
          pool.find((s) => occupancy.get(s.id)?.items.has(r.item_id)) ??
          pool.find((s) => !occupancy.has(s.id)) ??
          null;
        if (chosen) mark(chosen.id, r.item_id, r.lot);

        await tx.task.create({
          data: {
            tenantId,
            type: TaskType.PUTAWAY,
            itemId: r.item_id,
            lot: r.lot,
            plannedQuantity: r.uncovered,
            quantity: r.uncovered,
            fromLocationId: r.location_id,
            suggestedLocationId: chosen?.id ?? null,
          },
        });
        created++;
      }
      return { created };
    });
  }

  async complete(tenantId: string, userId: string, id: string, input: CompleteInput) {
    const dest = await this.prisma.location.findFirst({
      where: { tenantId, code: input.locationCode },
      select: { id: true, isActive: true, type: true, warehouseId: true },
    });
    if (
      !dest ||
      !dest.isActive ||
      (dest.type !== LocationType.RESERVE && dest.type !== LocationType.PICK_FACE)
    ) {
      fail('locationCode', 'Choose an active storage location');
    }

    return this.prisma.$transaction(async (tx) => {
      // Lock the task, so two people confirming it at once are handled one after the other.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM tasks
        WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid AND type = 'PUTAWAY'
        FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundException('Task not found');

      const task = await tx.task.findUniqueOrThrow({ where: { id } });
      if (task.status !== TaskStatus.OPEN) {
        throw new ConflictException({
          message: 'Task closed',
          errors: { quantity: ['This task is already completed or cancelled'] },
        });
      }
      if (input.quantity > task.quantity) {
        fail('quantity', `Only ${task.quantity} left to put away`);
      }
      if (dest.id === task.fromLocationId) fail('locationCode', 'Choose a different location');

      const origin = await tx.location.findUniqueOrThrow({
        where: { id: task.fromLocationId },
        select: { warehouseId: true },
      });
      if (origin.warehouseId !== dest.warehouseId) {
        fail('locationCode', 'Choose a location in the same warehouse');
      }

      await this.inventory.post(tx, {
        tenantId,
        userId,
        type: MovementType.MOVE,
        itemId: task.itemId,
        lot: task.lot,
        quantity: input.quantity,
        from: { locationId: task.fromLocationId, status: task.stockStatus },
        to: { locationId: dest.id, status: task.stockStatus },
        reference: `T-${task.number}`,
      });

      const finished = input.quantity === task.quantity;
      await tx.task.update({
        where: { id },
        data: finished
          ? {
              status: TaskStatus.DONE,
              completedAt: new Date(),
              completedById: userId,
              completedLocationId: dest.id,
            }
          : { quantity: { decrement: input.quantity } },
      });

      return { finished, remaining: task.quantity - input.quantity };
    });
  }

  async cancel(tenantId: string, id: string) {
    const changed = await this.prisma.task.updateMany({
      where: { id, tenantId, type: TaskType.PUTAWAY, status: TaskStatus.OPEN },
      data: { status: TaskStatus.CANCELLED },
    });
    if (changed.count === 0) {
      const exists = await this.prisma.task.findFirst({ where: { id, tenantId }, select: { id: true } });
      if (!exists) throw new NotFoundException('Task not found');
      throw new ConflictException({
        message: 'Task closed',
        errors: { task: ['This task is already completed or cancelled'] },
      });
    }
    return { cancelled: true };
  }
}
