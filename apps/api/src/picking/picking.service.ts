import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LocationType,
  MovementType,
  OrderStatus,
  Prisma,
  TaskStatus,
  TaskType,
} from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { createPickTasks } from './pick-tasks.js';
import type { PickInput } from './picking.schema.js';

export type PickQuery = {
  status?: string;
  order?: string;
  search?: string;
  page?: string;
  pageSize?: string;
};

const pickSelect = {
  id: true,
  number: true,
  status: true,
  plannedQuantity: true,
  quantity: true,
  lot: true,
  completedAt: true,
  item: { select: { sku: true, name: true, baseUom: true } },
  fromLocation: { select: { code: true, zone: { select: { code: true, name: true } } } },
  suggestedLocation: { select: { code: true } },
  completedLocation: { select: { code: true } },
  completedBy: { select: { firstName: true, lastName: true } },
  salesOrder: { select: { number: true, customer: { select: { name: true } } } },
} satisfies Prisma.TaskSelect;

function fail(field: string, message: string): never {
  throw new BadRequestException({ message: 'Validation failed', errors: { [field]: [message] } });
}

function isBusy(e: unknown) {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    (e.code === 'P2034' || (e.code === 'P2010' && /40P01|40001/.test(e.message)))
  );
}

@Injectable()
export class PickingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  // ---------- reading ----------

  async list(tenantId: string, query: PickQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(query.pageSize) || 100));
    const filter = query.status === 'done' ? 'done' : query.status === 'all' ? 'all' : 'open';
    const statuses =
      filter === 'open'
        ? [TaskStatus.OPEN]
        : filter === 'done'
          ? [TaskStatus.DONE]
          : [TaskStatus.OPEN, TaskStatus.DONE];
    const search = query.search?.trim();
    const order = query.order?.trim().toUpperCase();

    const where: Prisma.TaskWhereInput = {
      tenantId,
      type: TaskType.PICK,
      status: { in: statuses },
      ...(order ? { salesOrder: { number: order } } : {}),
      ...(search
        ? {
            OR: [
              { item: { sku: { contains: search, mode: 'insensitive' } } },
              { item: { name: { contains: search, mode: 'insensitive' } } },
              { fromLocation: { code: { contains: search, mode: 'insensitive' } } },
              { salesOrder: { number: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    // Open tasks come back in walking order.
    const orderBy: Prisma.TaskOrderByWithRelationInput[] =
      filter === 'open' ? [{ fromLocation: { code: 'asc' } }, { number: 'asc' }] : [{ number: 'desc' }];

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: pickSelect,
      }),
      this.prisma.task.count({ where }),
    ]);

    return { data: rows, total, page, pageSize };
  }

  async overview(tenantId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [open, doneToday, orders] = await Promise.all([
      this.prisma.task.aggregate({
        where: { tenantId, type: TaskType.PICK, status: TaskStatus.OPEN },
        _count: true,
        _sum: { quantity: true },
      }),
      this.prisma.task.count({
        where: {
          tenantId,
          type: TaskType.PICK,
          status: TaskStatus.DONE,
          completedAt: { gte: startOfDay },
        },
      }),
      this.prisma.salesOrder.findMany({
        where: {
          tenantId,
          status: { in: [OrderStatus.RELEASED, OrderStatus.PICKING, OrderStatus.PICKED] },
        },
        orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
        take: 60,
        select: {
          id: true,
          number: true,
          status: true,
          dueDate: true,
          customer: { select: { name: true } },
          tasks: {
            where: { type: TaskType.PICK, status: { not: TaskStatus.CANCELLED } },
            select: { plannedQuantity: true, quantity: true, status: true },
          },
        },
      }),
    ]);

    const mapped = orders.map(({ tasks, ...o }) => ({
      ...o,
      tasks: tasks.length,
      planned: tasks.reduce((n, t) => n + t.plannedQuantity, 0),
      picked: tasks.reduce(
        (n, t) => n + (t.status === TaskStatus.DONE ? t.plannedQuantity : t.plannedQuantity - t.quantity),
        0,
      ),
    }));

    return {
      summary: {
        openTasks: open._count,
        openUnits: open._sum.quantity ?? 0,
        activeOrders: mapped.filter((o) => o.status !== OrderStatus.PICKED).length,
        unsynced: mapped.filter((o) => o.status === OrderStatus.RELEASED && o.tasks === 0).length,
        doneToday,
      },
      orders: mapped,
    };
  }

  // ---------- actions ----------

  /** Creates pick tasks for released orders that do not have any (for example, orders released before picking existed). */
  async sync(tenantId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
      const orders = await tx.salesOrder.findMany({
        where: {
          tenantId,
          status: OrderStatus.RELEASED,
          tasks: { none: { type: TaskType.PICK } },
        },
        select: { id: true },
      });
      let created = 0;
      for (const o of orders) created += await createPickTasks(tx, tenantId, o.id);
      return { orders: orders.length, created };
    });
  }

  async complete(tenantId: string, userId: string, id: string, input: PickInput) {
    const dest = await this.prisma.location.findFirst({
      where: { tenantId, code: input.locationCode },
      select: { id: true, isActive: true, type: true, warehouseId: true },
    });
    if (!dest || !dest.isActive || dest.type !== LocationType.PACK_STATION) {
      fail('locationCode', 'Choose an active pack station');
    }

    // A quick look (no lock) to learn which order this task belongs to.
    const peek = await this.prisma.task.findFirst({
      where: { id, tenantId, type: TaskType.PICK },
      select: { salesOrderId: true },
    });
    if (!peek?.salesOrderId) throw new NotFoundException('Task not found');
    const orderId = peek.salesOrderId;

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Always lock in the same order (company, order, task), so nothing can deadlock.
        await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM sales_orders WHERE id = ${orderId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;

        const task = await tx.task.findUniqueOrThrow({ where: { id } });
        if (task.status !== TaskStatus.OPEN) {
          throw new ConflictException({
            message: 'Task closed',
            errors: { quantity: ['This task is already completed or cancelled'] },
          });
        }
        if (input.quantity > task.quantity) {
          fail('quantity', `Only ${task.quantity} left to pick`);
        }

        const origin = await tx.location.findUniqueOrThrow({
          where: { id: task.fromLocationId },
          select: { warehouseId: true },
        });
        if (origin.warehouseId !== dest.warehouseId) {
          fail('locationCode', 'Choose a pack station in the same warehouse');
        }

        const lineId = task.orderLineId;
        const missing = () =>
          new ConflictException({
            message: 'Reservation missing',
            errors: {
              quantity: ['The reservation for this pick is gone. Ask a supervisor to review the order.'],
            },
          });
        if (!lineId) throw missing();

        // 1. Release the reservation on the shelf.
        const shelf = await tx.inventoryBalance.findFirst({
          where: {
            tenantId,
            locationId: task.fromLocationId,
            itemId: task.itemId,
            lot: task.lot,
            status: task.stockStatus,
          },
          select: { id: true },
        });
        const alloc = shelf
          ? await tx.allocation.findUnique({
              where: { orderLineId_balanceId: { orderLineId: lineId, balanceId: shelf.id } },
            })
          : null;
        if (!shelf || !alloc || alloc.quantity < input.quantity) throw missing();

        const released = await tx.$executeRaw`
          UPDATE inventory_balances
          SET allocated_quantity = allocated_quantity - ${input.quantity}::int, updated_at = now()
          WHERE id = ${shelf.id}::uuid AND allocated_quantity >= ${input.quantity}::int`;
        if (released === 0) throw missing();

        if (alloc.quantity === input.quantity) {
          await tx.allocation.delete({ where: { id: alloc.id } });
        } else {
          await tx.allocation.update({
            where: { id: alloc.id },
            data: { quantity: { decrement: input.quantity } },
          });
        }

        // 2. Move the stock to the pack station through the ledger.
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

        // 3. The reservation follows the stock to the pack station.
        const staged = await tx.inventoryBalance.findFirstOrThrow({
          where: {
            tenantId,
            locationId: dest.id,
            itemId: task.itemId,
            lot: task.lot,
            status: task.stockStatus,
          },
          select: { id: true },
        });
        const reserved = await tx.$executeRaw`
          UPDATE inventory_balances
          SET allocated_quantity = allocated_quantity + ${input.quantity}::int, updated_at = now()
          WHERE id = ${staged.id}::uuid
            AND allocated_quantity + ${input.quantity}::int <= quantity`;
        if (reserved === 0) throw missing();
        await tx.allocation.upsert({
          where: { orderLineId_balanceId: { orderLineId: lineId, balanceId: staged.id } },
          create: { tenantId, orderLineId: lineId, balanceId: staged.id, quantity: input.quantity },
          update: { quantity: { increment: input.quantity } },
        });

        // 4. Update the task, then the order.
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

        const stillOpen = await tx.task.count({
          where: { salesOrderId: orderId, type: TaskType.PICK, status: TaskStatus.OPEN },
        });
        const orderStatus = stillOpen === 0 ? OrderStatus.PICKED : OrderStatus.PICKING;
        await tx.salesOrder.update({ where: { id: orderId }, data: { status: orderStatus } });

        return { finished, remaining: task.quantity - input.quantity, orderStatus };
      });
    } catch (e) {
      if (isBusy(e)) {
        throw new ConflictException({
          message: 'Busy',
          errors: { quantity: ['The warehouse is busy right now. Please try again.'] },
        });
      }
      throw e;
    }
  }
}
