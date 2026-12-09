import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InventoryStatus, MovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdjustInput, MoveInput, StatusInput } from './inventory.schema.js';

export type PageQuery = {
  search?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

export type Leg = { locationId: string; status: InventoryStatus };

export type PostInput = {
  tenantId: string;
  userId: string;
  type: MovementType;
  itemId: string;
  lot: string;
  quantity: number;
  from?: Leg;
  to?: Leg;
  reasonCode?: string;
  note?: string | null;
  reference?: string | null;
};

type Op = { kind: 'take' | 'put'; leg: Leg; key: string };

function fail(field: string, message: string): never {
  throw new BadRequestException({ message: 'Validation failed', errors: { [field]: [message] } });
}

// Identifies one pile of stock. The empty slot is reserved for the LPN (Step 12).
function stockKey(locationId: string, itemId: string, lot: string, status: InventoryStatus) {
  return [locationId, itemId, '', lot, status].join('|');
}

function paging(query: PageQuery) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 15));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- lookups ----------

  private async item(tenantId: string, sku: string, lot: string) {
    const item = await this.prisma.item.findFirst({
      where: { tenantId, sku },
      select: { id: true, isActive: true, isLotTracked: true, isSerialTracked: true },
    });
    if (!item) fail('sku', 'Item not found');
    if (!item.isActive) fail('sku', 'Item is inactive');
    if (item.isSerialTracked) fail('sku', 'Serial-tracked items are not supported yet');
    if (item.isLotTracked && !lot) fail('lot', 'Lot is required for this item');
    if (!item.isLotTracked && lot) fail('lot', 'This item does not use lots');
    return item;
  }

  private async location(tenantId: string, code: string, field: string) {
    const loc = await this.prisma.location.findFirst({
      where: { tenantId, code },
      select: { id: true, isActive: true },
    });
    if (!loc) fail(field, 'Location not found');
    if (!loc.isActive) fail(field, 'Location is inactive');
    return loc;
  }

  private async reason(tenantId: string, code: string) {
    const found = await this.prisma.reasonCode.findFirst({
      where: { tenantId, code, isActive: true },
      select: { id: true },
    });
    if (!found) fail('reasonCode', 'Unknown reason code');
  }

  // ---------- the one place stock changes ----------

  async post(tx: Prisma.TransactionClient, m: PostInput) {
    const ops: Op[] = [];
    if (m.from) {
      ops.push({ kind: 'take', leg: m.from, key: stockKey(m.from.locationId, m.itemId, m.lot, m.from.status) });
    }
    if (m.to) {
      ops.push({ kind: 'put', leg: m.to, key: stockKey(m.to.locationId, m.itemId, m.lot, m.to.status) });
    }
    // Always touch rows in the same order, so two moves in opposite directions cannot deadlock.
    ops.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    for (const op of ops) {
      if (op.kind === 'take') {
        // One atomic statement: only succeeds if enough stock is still there.
        const changed = await tx.$executeRaw`
          UPDATE inventory_balances
          SET quantity = quantity - ${m.quantity}::int, updated_at = now()
          WHERE tenant_id = ${m.tenantId}::uuid
            AND stock_key = ${op.key}
            AND quantity - allocated_quantity >= ${m.quantity}::int`;
        if (changed === 0) {
          throw new ConflictException({
            message: 'Not enough stock',
            errors: { quantity: ['Not enough free stock at that location (stock reserved for orders cannot be moved)'] },
          });
        }
      } else {
        await tx.$executeRaw`
          INSERT INTO inventory_balances
            (id, tenant_id, stock_key, location_id, item_id, lot, status, quantity, updated_at)
          VALUES
            (gen_random_uuid(), ${m.tenantId}::uuid, ${op.key}, ${op.leg.locationId}::uuid,
             ${m.itemId}::uuid, ${m.lot}, ${op.leg.status}::"InventoryStatus", ${m.quantity}::int, now())
          ON CONFLICT (tenant_id, stock_key)
          DO UPDATE SET quantity = inventory_balances.quantity + EXCLUDED.quantity, updated_at = now()`;
      }
    }

    return tx.inventoryMovement.create({
      data: {
        tenantId: m.tenantId,
        type: m.type,
        itemId: m.itemId,
        lot: m.lot,
        quantity: m.quantity,
        fromLocationId: m.from?.locationId,
        fromStatus: m.from?.status,
        toLocationId: m.to?.locationId,
        toStatus: m.to?.status,
        reasonCode: m.reasonCode,
        note: m.note,
        reference: m.reference,
        userId: m.userId,
      },
      select: { id: true, type: true, quantity: true, createdAt: true },
    });
  }

  // ---------- actions ----------

  async adjust(tenantId: string, userId: string, input: AdjustInput) {
    const item = await this.item(tenantId, input.sku, input.lot);
    const loc = await this.location(tenantId, input.locationCode, 'locationCode');
    await this.reason(tenantId, input.reasonCode);

    const leg: Leg = { locationId: loc.id, status: input.status };
    return this.prisma.$transaction((tx) =>
      this.post(tx, {
        tenantId,
        userId,
        type: MovementType.ADJUSTMENT,
        itemId: item.id,
        lot: input.lot,
        quantity: input.quantity,
        ...(input.direction === 'increase' ? { to: leg } : { from: leg }),
        reasonCode: input.reasonCode,
        note: input.note,
      }),
    );
  }

  async move(tenantId: string, userId: string, input: MoveInput) {
    const item = await this.item(tenantId, input.sku, input.lot);
    const from = await this.location(tenantId, input.fromLocationCode, 'fromLocationCode');
    const to = await this.location(tenantId, input.toLocationCode, 'toLocationCode');

    return this.prisma.$transaction((tx) =>
      this.post(tx, {
        tenantId,
        userId,
        type: MovementType.MOVE,
        itemId: item.id,
        lot: input.lot,
        quantity: input.quantity,
        from: { locationId: from.id, status: input.status },
        to: { locationId: to.id, status: input.status },
        note: input.note,
      }),
    );
  }

  async changeStatus(tenantId: string, userId: string, input: StatusInput) {
    const item = await this.item(tenantId, input.sku, input.lot);
    const loc = await this.location(tenantId, input.locationCode, 'locationCode');
    await this.reason(tenantId, input.reasonCode);

    return this.prisma.$transaction((tx) =>
      this.post(tx, {
        tenantId,
        userId,
        type: MovementType.STATUS_CHANGE,
        itemId: item.id,
        lot: input.lot,
        quantity: input.quantity,
        from: { locationId: loc.id, status: input.fromStatus },
        to: { locationId: loc.id, status: input.toStatus },
        reasonCode: input.reasonCode,
        note: input.note,
      }),
    );
  }

  // ---------- reading ----------

  async balances(tenantId: string, query: PageQuery) {
    const { page, pageSize, skip } = paging(query);
    const search = query.search?.trim();
    const validStatus = Object.values(InventoryStatus).includes(query.status as InventoryStatus);

    const where: Prisma.InventoryBalanceWhereInput = {
      tenantId,
      quantity: { gt: 0 },
      ...(validStatus ? { status: query.status as InventoryStatus } : {}),
      ...(search
        ? {
            OR: [
              { item: { sku: { contains: search, mode: 'insensitive' } } },
              { item: { name: { contains: search, mode: 'insensitive' } } },
              { location: { code: { contains: search, mode: 'insensitive' } } },
              { lot: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inventoryBalance.findMany({
        where,
        orderBy: [{ item: { sku: 'asc' } }, { location: { code: 'asc' } }, { lot: 'asc' }],
        skip,
        take: pageSize,
        select: {
          id: true,
          lot: true,
          status: true,
          quantity: true,
          item: { select: { sku: true, name: true, baseUom: true } },
          location: { select: { code: true } },
        },
      }),
      this.prisma.inventoryBalance.count({ where }),
    ]);

    return { data: rows, total, page, pageSize };
  }

  async movements(tenantId: string, query: PageQuery) {
    const { page, pageSize, skip } = paging(query);
    const search = query.search?.trim();

    const where: Prisma.InventoryMovementWhereInput = {
      tenantId,
      ...(search
        ? {
            OR: [
              { item: { sku: { contains: search, mode: 'insensitive' } } },
              { item: { name: { contains: search, mode: 'insensitive' } } },
              { fromLocation: { code: { contains: search, mode: 'insensitive' } } },
              { toLocation: { code: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        select: {
          id: true,
          type: true,
          quantity: true,
          lot: true,
          fromStatus: true,
          toStatus: true,
          reasonCode: true,
          note: true,
          reference: true,
          createdAt: true,
          item: { select: { sku: true, name: true } },
          fromLocation: { select: { code: true } },
          toLocation: { select: { code: true } },
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);

    return { data: rows, total, page, pageSize };
  }

  reasons(tenantId: string) {
    return this.prisma.reasonCode.findMany({
      where: { tenantId, isActive: true },
      orderBy: { code: 'asc' },
      select: { code: true, description: true },
    });
  }

  /** Rebuilds what every balance should be from the movements, and reports any difference. */
  async reconcile(tenantId: string) {
    const mismatches = await this.prisma.$queryRaw<
      Array<{
        sku: string;
        location_code: string;
        lot: string;
        status: string;
        ledger_qty: number;
        balance_qty: number;
      }>
    >`
      WITH moves AS (
        SELECT item_id, lot, to_location_id AS location_id, to_status AS status, quantity AS qty
        FROM inventory_movements
        WHERE tenant_id = ${tenantId}::uuid AND to_location_id IS NOT NULL
        UNION ALL
        SELECT item_id, lot, from_location_id, from_status, -quantity
        FROM inventory_movements
        WHERE tenant_id = ${tenantId}::uuid AND from_location_id IS NOT NULL
      ),
      expected AS (
        SELECT item_id, lot, location_id, status, SUM(qty)::int AS qty
        FROM moves
        GROUP BY item_id, lot, location_id, status
      )
      SELECT i.sku,
             l.code AS location_code,
             COALESCE(e.lot, b.lot) AS lot,
             COALESCE(e.status, b.status)::text AS status,
             COALESCE(e.qty, 0)::int AS ledger_qty,
             COALESCE(b.quantity, 0)::int AS balance_qty
      FROM expected e
      FULL OUTER JOIN (SELECT * FROM inventory_balances WHERE tenant_id = ${tenantId}::uuid) b
        ON b.item_id = e.item_id AND b.location_id = e.location_id
       AND b.lot = e.lot AND b.status = e.status
      JOIN items i ON i.id = COALESCE(e.item_id, b.item_id)
      JOIN locations l ON l.id = COALESCE(e.location_id, b.location_id)
      WHERE COALESCE(e.qty, 0) <> COALESCE(b.quantity, 0)
      ORDER BY i.sku, l.code`;

    const checked = await this.prisma.inventoryBalance.count({ where: { tenantId } });
    return { ok: mismatches.length === 0, checked, mismatchCount: mismatches.length, mismatches };
  }
}