import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CloseCartonInput } from './packing.schema.js';

function isBusy(e: unknown) {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    (e.code === 'P2034' || (e.code === 'P2010' && /40P01|40001/.test(e.message)))
  );
}

function busy(): never {
  throw new ConflictException({
    message: 'Busy',
    errors: { lines: ['The warehouse is busy right now. Please try again.'] },
  });
}

@Injectable()
export class PackingService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- reading ----------

  async queue(tenantId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [orders, cartonsToday] = await Promise.all([
      this.prisma.salesOrder.findMany({
        where: { tenantId, status: { in: [OrderStatus.PICKED, OrderStatus.PACKED] } },
        orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
        take: 80,
        select: {
          id: true,
          number: true,
          status: true,
          dueDate: true,
          customer: { select: { name: true } },
          lines: { select: { orderedQty: true, packedQty: true } },
          _count: { select: { cartons: true } },
        },
      }),
      this.prisma.carton.count({ where: { tenantId, createdAt: { gte: startOfDay } } }),
    ]);

    const mapped = orders
      .map(({ lines, _count, ...o }) => ({
        ...o,
        lineCount: lines.length,
        ordered: lines.reduce((n, l) => n + l.orderedQty, 0),
        packed: lines.reduce((n, l) => n + l.packedQty, 0),
        cartons: _count.cartons,
      }))
      // Orders still to pack first; finished ones below (the sort keeps due-date order inside each group).
      .sort((a, b) => Number(a.status === OrderStatus.PACKED) - Number(b.status === OrderStatus.PACKED));

    const waiting = mapped.filter((o) => o.status === OrderStatus.PICKED);
    return {
      summary: {
        waiting: waiting.length,
        unitsToPack: waiting.reduce((n, o) => n + (o.ordered - o.packed), 0),
        cartonsToday,
      },
      orders: mapped,
    };
  }

  async detail(tenantId: string, id: string) {
    const order = await this.prisma.salesOrder.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        number: true,
        status: true,
        dueDate: true,
        customer: { select: { name: true } },
        lines: {
          orderBy: { item: { sku: 'asc' } },
          select: {
            id: true,
            orderedQty: true,
            packedQty: true,
            item: {
              select: {
                sku: true,
                name: true,
                baseUom: true,
                weightKg: true,
                barcodes: { select: { barcode: true, uomCode: true } },
                uoms: { select: { code: true, quantity: true } },
              },
            },
          },
        },
        cartons: {
          orderBy: { number: 'asc' },
          select: {
            id: true,
            number: true,
            weightKg: true,
            createdAt: true,
            packedBy: { select: { firstName: true, lastName: true } },
            lines: {
              select: {
                quantity: true,
                orderLine: { select: { item: { select: { sku: true, name: true } } } },
              },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    // Where the picked stock is waiting.
    const stock = await this.prisma.allocation.findMany({
      where: { orderLine: { salesOrderId: id } },
      select: { balance: { select: { location: { select: { code: true } } } } },
    });
    const stations = [...new Set(stock.map((s) => s.balance.location.code))].sort();

    const lines = order.lines.map(({ item, ...l }) => {
      const unitsOf = (uomCode: string) =>
        uomCode === item.baseUom ? 1 : (item.uoms.find((u) => u.code === uomCode)?.quantity ?? 1);
      return {
        ...l,
        item: { sku: item.sku, name: item.name, baseUom: item.baseUom, weightKg: item.weightKg },
        // What a scanner can read for this item, and how many units each scan means.
        scanCodes: [
          { code: item.sku, units: 1 },
          ...item.barcodes.map((b) => ({ code: b.barcode, units: unitsOf(b.uomCode) })),
        ],
      };
    });

    return { ...order, lines, stations };
  }

  /** Checks that every packed count agrees with the carton contents behind it. */
  async check(tenantId: string) {
    const mismatches = await this.prisma.$queryRaw<
      { number: string; sku: string; line_packed: number; carton_total: number }[]
    >`
      SELECT o.number, i.sku,
             ol.packed_qty::int AS line_packed,
             COALESCE(c.q, 0)::int AS carton_total
      FROM sales_order_lines ol
      JOIN sales_orders o ON o.id = ol.sales_order_id
      JOIN items i ON i.id = ol.item_id
      LEFT JOIN (
        SELECT order_line_id, SUM(quantity)::int AS q FROM carton_lines GROUP BY order_line_id
      ) c ON c.order_line_id = ol.id
      WHERE o.tenant_id = ${tenantId}::uuid AND ol.packed_qty <> COALESCE(c.q, 0)`;
    return { ok: mismatches.length === 0, mismatches };
  }

  // ---------- actions ----------

  async close(tenantId: string, userId: string, orderId: string, input: CloseCartonInput) {
    const weightKg = Math.round(input.weightKg * 1000) / 1000;

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Cartons on the same order are closed one at a time.
        const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
          SELECT id, status::text AS status FROM sales_orders
          WHERE id = ${orderId}::uuid AND tenant_id = ${tenantId}::uuid
          FOR UPDATE`;
        if (locked.length === 0) throw new NotFoundException('Order not found');
        if (locked[0].status !== OrderStatus.PICKED) {
          throw new ConflictException({
            message: 'Wrong status',
            errors: { lines: ['This order is not waiting to be packed'] },
          });
        }

        const lines = await tx.salesOrderLine.findMany({
          where: { salesOrderId: orderId },
          select: { id: true, orderedQty: true, packedQty: true },
        });
        const byId = new Map(lines.map((l) => [l.id, l]));

        const errors: Record<string, string[]> = {};
        for (const l of input.lines) {
          const line = byId.get(l.lineId);
          if (!line) errors.lines = ['A line does not belong to this order'];
          else {
            const left = line.orderedQty - line.packedQty;
            if (l.quantity > left) {
              errors[`line_${l.lineId}`] = [left > 0 ? `Only ${left} left to pack` : 'Nothing left to pack'];
            }
          }
        }
        if (Object.keys(errors).length > 0) {
          throw new BadRequestException({ message: 'Validation failed', errors });
        }

        // The database refuses anything beyond the ordered quantity, even if two requests race.
        for (const l of [...input.lines].sort((a, b) => (a.lineId < b.lineId ? -1 : 1))) {
          const changed = await tx.$executeRaw`
            UPDATE sales_order_lines
            SET packed_qty = packed_qty + ${l.quantity}::int
            WHERE id = ${l.lineId}::uuid AND packed_qty + ${l.quantity}::int <= ordered_qty`;
          if (changed === 0) {
            throw new ConflictException({
              message: 'Too many units',
              errors: { [`line_${l.lineId}`]: ['Not enough left to pack'] },
            });
          }
        }

        const [row] = await tx.$queryRaw<{ next: number }[]>`
          SELECT COALESCE(MAX(number), 0) + 1 AS next FROM cartons WHERE sales_order_id = ${orderId}::uuid`;

        const carton = await tx.carton.create({
          data: {
            tenantId,
            salesOrderId: orderId,
            number: Number(row.next),
            weightKg,
            packedById: userId,
            lines: { create: input.lines.map((l) => ({ orderLineId: l.lineId, quantity: l.quantity })) },
          },
          select: { id: true, number: true },
        });

        const after = await tx.salesOrderLine.findMany({
          where: { salesOrderId: orderId },
          select: { orderedQty: true, packedQty: true },
        });
        const done = after.every((l) => l.packedQty >= l.orderedQty);
        if (done) {
          await tx.salesOrder.update({ where: { id: orderId }, data: { status: OrderStatus.PACKED } });
        }

        return {
          cartonId: carton.id,
          number: carton.number,
          orderStatus: done ? OrderStatus.PACKED : OrderStatus.PICKED,
        };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async voidCarton(tenantId: string, cartonId: string) {
    const peek = await this.prisma.carton.findFirst({
      where: { id: cartonId, tenantId },
      select: { salesOrderId: true },
    });
    if (!peek) throw new NotFoundException('Carton not found');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ status: string; shipment_id: string | null }[]>`
          SELECT status::text AS status, shipment_id::text AS shipment_id FROM sales_orders
          WHERE id = ${peek.salesOrderId}::uuid FOR UPDATE`;
        const editable: string[] = [OrderStatus.PICKED, OrderStatus.PACKED];
        if (locked.length === 0 || !editable.includes(locked[0].status)) {
          throw new ConflictException({
            message: 'Wrong status',
            errors: { carton: ['This order has already moved on, so its cartons cannot be removed'] },
          });
        }

        if (locked[0].shipment_id) {
          throw new ConflictException({
            message: 'On a shipment',
            errors: { carton: ['This order is on a shipment. Remove it from the shipment first.'] },
          });
        }

        const carton = await tx.carton.findUnique({ where: { id: cartonId }, include: { lines: true } });
        if (!carton) {
          throw new ConflictException({
            message: 'Gone',
            errors: { carton: ['This carton was already removed'] },
          });
        }

        for (const l of [...carton.lines].sort((a, b) => (a.orderLineId < b.orderLineId ? -1 : 1))) {
          const changed = await tx.$executeRaw`
            UPDATE sales_order_lines
            SET packed_qty = packed_qty - ${l.quantity}::int
            WHERE id = ${l.orderLineId}::uuid AND packed_qty >= ${l.quantity}::int`;
          if (changed === 0) {
            throw new ConflictException({
              message: 'Inconsistent',
              errors: { carton: ['Packed counts do not match this carton. Ask a supervisor to review.'] },
            });
          }
        }

        await tx.carton.delete({ where: { id: cartonId } });
        await tx.salesOrder.update({
          where: { id: peek.salesOrderId },
          data: { status: OrderStatus.PICKED },
        });
        return { voided: true, orderStatus: OrderStatus.PICKED };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }
}
