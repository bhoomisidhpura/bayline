import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { cancelPickTasks, createPickTasks } from '../picking/pick-tasks.js';
import type { CreateOrderInput } from './orders.schema.js';

export type OrderQuery = {
  search?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

const detailSelect = {
  id: true,
  number: true,
  status: true,
  dueDate: true,
  createdAt: true,
  customer: { select: { code: true, name: true } },
  lines: {
    orderBy: { item: { sku: 'asc' } },
    select: {
      id: true,
      orderedQty: true,
      allocatedQty: true,
      item: { select: { sku: true, name: true, baseUom: true, isLotTracked: true } },
      allocations: {
        orderBy: { balance: { location: { code: 'asc' } } },
        select: {
          quantity: true,
          balance: { select: { lot: true, location: { select: { code: true } } } },
        },
      },
    },
  },
} satisfies Prisma.SalesOrderSelect;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Two writers colliding on the same rows get a clear "try again" instead of a crash. */
  private busy(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') {
      throw new ConflictException({
        message: 'Busy',
        errors: { order: ['The warehouse is busy right now. Please try again.'] },
      });
    }
    throw e;
  }

  private async lockTenant(tx: Prisma.TransactionClient, tenantId: string) {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
  }

  private async lockOrder(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const rows = await tx.$queryRaw<{ id: string; status: string }[]>`
      SELECT id, status::text AS status FROM sales_orders
      WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
      FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Order not found');
    return rows[0];
  }

  // ---------- reading ----------

  async list(tenantId: string, query: OrderQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(query.pageSize) || 100));
    const search = query.search?.trim();
    const wanted = Object.values(OrderStatus).includes(query.status as OrderStatus)
      ? [query.status as OrderStatus]
      : Object.values(OrderStatus).filter((s) => s !== OrderStatus.CANCELLED);

    const where: Prisma.SalesOrderWhereInput = {
      tenantId,
      status: { in: wanted },
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: 'insensitive' } },
              { customer: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesOrder.findMany({
        where,
        orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          number: true,
          status: true,
          dueDate: true,
          customer: { select: { code: true, name: true } },
          lines: { select: { orderedQty: true, allocatedQty: true } },
        },
      }),
      this.prisma.salesOrder.count({ where }),
    ]);

    const data = rows.map(({ lines, ...o }) => ({
      ...o,
      lineCount: lines.length,
      ordered: lines.reduce((n, l) => n + l.orderedQty, 0),
      allocated: lines.reduce((n, l) => n + l.allocatedQty, 0),
    }));
    return { data, total, page, pageSize };
  }

  customers(tenantId: string) {
    return this.prisma.customer.findMany({
      where: { tenantId, isActive: true },
      orderBy: { name: 'asc' },
      select: { code: true, name: true },
    });
  }

  async detail(tenantId: string, id: string) {
    const order = await this.prisma.salesOrder.findFirst({
      where: { id, tenantId },
      select: detailSelect,
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  /** Stock an order could be filled from, and how much of it is already promised. */
  async availability(tenantId: string, sku: string) {
    const [row] = await this.prisma.$queryRaw<{ on_hand: number; allocated: number }[]>`
      SELECT COALESCE(SUM(b.quantity), 0)::int AS on_hand,
             COALESCE(SUM(b.allocated_quantity), 0)::int AS allocated
      FROM inventory_balances b
      JOIN items i ON i.id = b.item_id
      JOIN locations l ON l.id = b.location_id
      WHERE b.tenant_id = ${tenantId}::uuid
        AND i.sku = ${sku.trim().toUpperCase()}
        AND b.status = 'AVAILABLE'
        AND l.is_active
        AND l.type IN ('PICK_FACE', 'RESERVE')`;
    return {
      sku: sku.trim().toUpperCase(),
      onHand: row.on_hand,
      allocated: row.allocated,
      free: row.on_hand - row.allocated,
    };
  }

  /** Checks that every reservation total agrees with the allocation rows behind it. */
  async check(tenantId: string) {
    const balances = await this.prisma.$queryRaw<
      { sku: string; location_code: string; lot: string; balance_allocated: number; allocation_total: number }[]
    >`
      SELECT i.sku, l.code AS location_code, b.lot,
             b.allocated_quantity::int AS balance_allocated,
             COALESCE(a.q, 0)::int AS allocation_total
      FROM inventory_balances b
      JOIN items i ON i.id = b.item_id
      JOIN locations l ON l.id = b.location_id
      LEFT JOIN (
        SELECT balance_id, SUM(quantity)::int AS q FROM allocations
        WHERE tenant_id = ${tenantId}::uuid GROUP BY balance_id
      ) a ON a.balance_id = b.id
      WHERE b.tenant_id = ${tenantId}::uuid AND b.allocated_quantity <> COALESCE(a.q, 0)`;

    const lines = await this.prisma.$queryRaw<
      { number: string; sku: string; line_allocated: number; allocation_total: number }[]
    >`
      SELECT o.number, i.sku,
             ol.allocated_qty::int AS line_allocated,
             COALESCE(a.q, 0)::int AS allocation_total
      FROM sales_order_lines ol
      JOIN sales_orders o ON o.id = ol.sales_order_id
      JOIN items i ON i.id = ol.item_id
      LEFT JOIN (
        SELECT order_line_id, SUM(quantity)::int AS q FROM allocations GROUP BY order_line_id
      ) a ON a.order_line_id = ol.id
      WHERE o.tenant_id = ${tenantId}::uuid AND ol.allocated_qty <> COALESCE(a.q, 0)`;

    return {
      ok: balances.length === 0 && lines.length === 0,
      balanceMismatches: balances,
      lineMismatches: lines,
    };
  }

  // ---------- actions ----------

  async create(tenantId: string, input: CreateOrderInput) {
    const customer = await this.prisma.customer.findFirst({
      where: { tenantId, code: input.customerCode, isActive: true },
      select: { id: true },
    });
    const items = await this.prisma.item.findMany({
      where: { tenantId, sku: { in: input.lines.map((l) => l.sku) } },
      select: { id: true, sku: true, isActive: true, isSerialTracked: true },
    });
    const bySku = new Map(items.map((i) => [i.sku, i]));

    const errors: Record<string, string[]> = {};
    if (!customer) errors.customerCode = ['Customer not found'];
    input.lines.forEach((l, idx) => {
      const it = bySku.get(l.sku);
      if (!it) errors[`line_${idx}`] = ['Item not found'];
      else if (!it.isActive) errors[`line_${idx}`] = ['Item is inactive'];
      else if (it.isSerialTracked) errors[`line_${idx}`] = ['Serial-tracked items are not supported yet'];
    });
    if (!customer || Object.keys(errors).length > 0) {
      throw new BadRequestException({ message: 'Validation failed', errors });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const [row] = await tx.$queryRaw<{ next: number }[]>`
          SELECT COALESCE(MAX(SUBSTRING(number FROM 4)::int), 5000) + 1 AS next
          FROM sales_orders
          WHERE tenant_id = ${tenantId}::uuid AND number ~ '^SO-[0-9]+$'`;

        return tx.salesOrder.create({
          data: {
            tenantId,
            number: `SO-${Number(row.next)}`,
            customerId: customer.id,
            dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00Z`) : null,
            lines: {
              create: input.lines.map((l) => ({
                itemId: bySku.get(l.sku)!.id,
                orderedQty: l.quantity,
              })),
            },
          },
          select: { id: true, number: true },
        });
      });
    } catch (e) {
      return this.busy(e);
    }
  }

  async allocate(tenantId: string, id: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Allocations run one at a time per company, so two orders never fight over the same units.
        await this.lockTenant(tx, tenantId);
        const order = await this.lockOrder(tx, tenantId, id);
        if (order.status !== OrderStatus.NEW) {
          throw new ConflictException({
            message: 'Wrong status',
            errors: { order: ['Only new orders can be allocated'] },
          });
        }

        const lines = await tx.salesOrderLine.findMany({
          where: { salesOrderId: id },
          orderBy: { itemId: 'asc' },
          select: { id: true, itemId: true, orderedQty: true, allocatedQty: true },
        });

        let allocatedNow = 0;
        let outstanding = 0;

        for (const line of lines) {
          let need = line.orderedQty - line.allocatedQty;
          if (need <= 0) continue;

          // Pick faces first, then lot, then location.
          const candidates = await tx.$queryRaw<{ id: string }[]>`
            SELECT b.id
            FROM inventory_balances b
            JOIN locations l ON l.id = b.location_id
            WHERE b.tenant_id = ${tenantId}::uuid
              AND b.item_id = ${line.itemId}::uuid
              AND b.status = 'AVAILABLE'
              AND b.quantity - b.allocated_quantity > 0
              AND l.is_active
              AND l.type IN ('PICK_FACE', 'RESERVE')
            ORDER BY (l.type = 'PICK_FACE') DESC, b.lot ASC, l.code ASC, b.id ASC`;

          let got = 0;
          for (const c of candidates) {
            if (need <= 0) break;

            // One atomic statement: lock the row, then take as much as is really free.
            const rows = await tx.$queryRaw<{ taken: number }[]>`
              WITH cur AS (
                SELECT id, GREATEST(quantity - allocated_quantity, 0) AS free
                FROM inventory_balances WHERE id = ${c.id}::uuid FOR UPDATE
              )
              UPDATE inventory_balances b
              SET allocated_quantity = b.allocated_quantity + LEAST(cur.free, ${need}::int),
                  updated_at = now()
              FROM cur
              WHERE b.id = cur.id AND cur.free > 0
              RETURNING LEAST(cur.free, ${need}::int)::int AS taken`;

            const taken = rows[0]?.taken ?? 0;
            if (taken <= 0) continue;

            await tx.allocation.upsert({
              where: { orderLineId_balanceId: { orderLineId: line.id, balanceId: c.id } },
              create: { tenantId, orderLineId: line.id, balanceId: c.id, quantity: taken },
              update: { quantity: { increment: taken } },
            });
            need -= taken;
            got += taken;
          }

          if (got > 0) {
            await tx.salesOrderLine.update({
              where: { id: line.id },
              data: { allocatedQty: { increment: got } },
            });
          }
          allocatedNow += got;
          outstanding += need;
        }

        const status = outstanding === 0 ? OrderStatus.ALLOCATED : OrderStatus.NEW;
        if (status === OrderStatus.ALLOCATED) {
          await tx.salesOrder.update({ where: { id }, data: { status } });
        }
        return { allocatedNow, outstanding, status };
      });
    } catch (e) {
      return this.busy(e);
    }
  }

  async release(tenantId: string, id: string) {
    const changed = await this.prisma.$transaction(async (tx) => {
      const r = await tx.salesOrder.updateMany({
        where: { id, tenantId, status: OrderStatus.ALLOCATED },
        data: { status: OrderStatus.RELEASED },
      });
      if (r.count > 0) await createPickTasks(tx, tenantId, id);
      return r;
    });
    if (changed.count === 0) {
      const exists = await this.prisma.salesOrder.findFirst({ where: { id, tenantId }, select: { id: true } });
      if (!exists) throw new NotFoundException('Order not found');
      throw new ConflictException({
        message: 'Wrong status',
        errors: { order: ['Only fully allocated orders can be released'] },
      });
    }
    return { status: OrderStatus.RELEASED };
  }

  async cancel(tenantId: string, id: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const order = await this.lockOrder(tx, tenantId, id);
        const cancellable: string[] = [OrderStatus.NEW, OrderStatus.ALLOCATED, OrderStatus.RELEASED];
        if (!cancellable.includes(order.status)) {
          throw new ConflictException({
            message: 'Wrong status',
            errors: { order: ['Only orders that have not started picking can be cancelled'] },
          });
        }

        const allocations = await tx.allocation.findMany({
          where: { orderLine: { salesOrderId: id } },
          orderBy: { balanceId: 'asc' },
          select: { balanceId: true, quantity: true },
        });
        for (const a of allocations) {
          await tx.$executeRaw`
            UPDATE inventory_balances
            SET allocated_quantity = allocated_quantity - ${a.quantity}::int, updated_at = now()
            WHERE id = ${a.balanceId}::uuid`;
        }
        await tx.allocation.deleteMany({ where: { orderLine: { salesOrderId: id } } });
        await cancelPickTasks(tx, id);
        await tx.salesOrderLine.updateMany({ where: { salesOrderId: id }, data: { allocatedQty: 0 } });
        await tx.salesOrder.update({ where: { id }, data: { status: OrderStatus.CANCELLED } });

        return { cancelled: true, unitsFreed: allocations.reduce((n, a) => n + a.quantity, 0) };
      });
    } catch (e) {
      return this.busy(e);
    }
  }
}
