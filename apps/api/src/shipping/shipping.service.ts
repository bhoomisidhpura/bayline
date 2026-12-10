import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LocationType, MovementType, OrderStatus, Prisma, ShipmentStatus } from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateShipmentInput, ShipInput } from './shipping.schema.js';

export type ShipmentQuery = { status?: string };

type Counted = {
  orders: { cartons: { loadedAt: Date | null; weightKg: Prisma.Decimal }[] }[];
};

function fail(field: string, message: string): never {
  throw new BadRequestException({ message: 'Validation failed', errors: { [field]: [message] } });
}

function clash(field: string, message: string): never {
  throw new ConflictException({ message, errors: { [field]: [message] } });
}

function isBusy(e: unknown) {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    (e.code === 'P2034' || (e.code === 'P2010' && /40P01|40001/.test(e.message)))
  );
}

function busy(): never {
  throw new ConflictException({
    message: 'Busy',
    errors: { shipment: ['The warehouse is busy right now. Please try again.'] },
  });
}

function stats(s: Counted) {
  const cartons = s.orders.flatMap((o) => o.cartons);
  return {
    orders: s.orders.length,
    cartons: cartons.length,
    loaded: cartons.filter((c) => c.loadedAt !== null).length,
    weightKg: cartons.reduce((n, c) => n + Number(c.weightKg), 0),
  };
}

@Injectable()
export class ShippingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  private async lockOpenShipment(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const rows = await tx.$queryRaw<{ status: string; number: string }[]>`
      SELECT status::text AS status, number FROM shipments
      WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
      FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Shipment not found');
    if (rows[0].status !== ShipmentStatus.OPEN) {
      clash('shipment', 'This shipment has already left or was cancelled');
    }
    return rows[0];
  }

  // ---------- reading ----------

  async overview(tenantId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [docks, open, ready, shippedToday] = await Promise.all([
      this.prisma.location.findMany({
        where: { tenantId, type: LocationType.SHIPPING_DOCK, isActive: true },
        orderBy: { code: 'asc' },
        select: { id: true, code: true },
      }),
      this.prisma.shipment.findMany({
        where: { tenantId, status: ShipmentStatus.OPEN },
        select: {
          id: true,
          number: true,
          dockId: true,
          carrier: { select: { name: true } },
          orders: { select: { cartons: { select: { loadedAt: true, weightKg: true } } } },
        },
      }),
      this.prisma.salesOrder.count({
        where: { tenantId, status: OrderStatus.PACKED, shipmentId: null },
      }),
      this.prisma.shipment.count({
        where: { tenantId, status: ShipmentStatus.SHIPPED, shippedAt: { gte: startOfDay } },
      }),
    ]);

    const byDock = new Map(open.map((s) => [s.dockId, s]));
    const doors = docks.map((d) => {
      const s = byDock.get(d.id);
      if (!s) return { code: d.code, shipment: null };
      const st = stats(s);
      return {
        code: d.code,
        shipment: {
          id: s.id,
          number: s.number,
          carrier: s.carrier.name,
          orders: st.orders,
          cartons: st.cartons,
          loaded: st.loaded,
        },
      };
    });

    const cartonsToLoad = open.reduce((n, s) => {
      const st = stats(s);
      return n + (st.cartons - st.loaded);
    }, 0);

    return {
      summary: { openShipments: open.length, readyOrders: ready, cartonsToLoad, shippedToday },
      doors,
    };
  }

  carriers(tenantId: string) {
    return this.prisma.carrier.findMany({
      where: { tenantId, isActive: true },
      orderBy: { name: 'asc' },
      select: { code: true, name: true },
    });
  }

  async readyOrders(tenantId: string) {
    const orders = await this.prisma.salesOrder.findMany({
      where: { tenantId, status: OrderStatus.PACKED, shipmentId: null },
      orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
      take: 100,
      select: {
        id: true,
        number: true,
        dueDate: true,
        customer: { select: { name: true } },
        cartons: { select: { weightKg: true } },
      },
    });
    return orders.map(({ cartons, ...o }) => ({
      ...o,
      cartons: cartons.length,
      weightKg: cartons.reduce((n, c) => n + Number(c.weightKg), 0),
    }));
  }

  async list(tenantId: string, query: ShipmentQuery) {
    const filter = query.status === 'shipped' ? 'shipped' : query.status === 'all' ? 'all' : 'open';
    const statuses =
      filter === 'open'
        ? [ShipmentStatus.OPEN]
        : filter === 'shipped'
          ? [ShipmentStatus.SHIPPED]
          : [ShipmentStatus.OPEN, ShipmentStatus.SHIPPED, ShipmentStatus.CANCELLED];

    const rows = await this.prisma.shipment.findMany({
      where: { tenantId, status: { in: statuses } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        number: true,
        status: true,
        trackingRef: true,
        createdAt: true,
        shippedAt: true,
        carrier: { select: { code: true, name: true } },
        dock: { select: { code: true } },
        orders: { select: { cartons: { select: { loadedAt: true, weightKg: true } } } },
      },
    });

    return { data: rows.map(({ orders, ...s }) => ({ ...s, ...stats({ orders }) })) };
  }

  async detail(tenantId: string, id: string) {
    const s = await this.prisma.shipment.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        number: true,
        status: true,
        trackingRef: true,
        createdAt: true,
        shippedAt: true,
        carrier: { select: { code: true, name: true } },
        dock: { select: { code: true } },
        shippedBy: { select: { firstName: true, lastName: true } },
        orders: {
          orderBy: { number: 'asc' },
          select: {
            id: true,
            number: true,
            dueDate: true,
            customer: { select: { name: true } },
            cartons: {
              orderBy: { number: 'asc' },
              select: { id: true, number: true, weightKg: true, loadedAt: true },
            },
          },
        },
      },
    });
    if (!s) throw new NotFoundException('Shipment not found');

    const { orders, ...rest } = s;
    return {
      ...rest,
      orders: orders.map((o) => ({
        id: o.id,
        number: o.number,
        dueDate: o.dueDate,
        customer: o.customer,
        cartons: o.cartons.map((c) => ({
          id: c.id,
          number: c.number,
          code: `${o.number}-C${c.number}`,
          weightKg: Number(c.weightKg),
          loadedAt: c.loadedAt,
        })),
      })),
      totals: stats({ orders }),
    };
  }

  /** Checks that every shipped shipment removed exactly the stock it should, and left no reservations. */
  async check(tenantId: string) {
    const shipments = await this.prisma.$queryRaw<
      { number: string; ordered: number; moved: number }[]
    >`
      SELECT s.number,
             COALESCE(o.units, 0)::int AS ordered,
             COALESCE(m.units, 0)::int AS moved
      FROM shipments s
      LEFT JOIN (
        SELECT o.shipment_id, SUM(ol.ordered_qty) AS units
        FROM sales_orders o JOIN sales_order_lines ol ON ol.sales_order_id = o.id
        WHERE o.shipment_id IS NOT NULL
        GROUP BY o.shipment_id
      ) o ON o.shipment_id = s.id
      LEFT JOIN (
        SELECT reference, SUM(quantity) AS units
        FROM inventory_movements
        WHERE tenant_id = ${tenantId}::uuid AND type = 'SHIPMENT'
        GROUP BY reference
      ) m ON m.reference = s.number
      WHERE s.tenant_id = ${tenantId}::uuid AND s.status = 'SHIPPED'
        AND COALESCE(o.units, 0) <> COALESCE(m.units, 0)`;

    const leftovers = await this.prisma.$queryRaw<{ number: string }[]>`
      SELECT DISTINCT o.number
      FROM sales_orders o
      JOIN sales_order_lines ol ON ol.sales_order_id = o.id
      JOIN allocations a ON a.order_line_id = ol.id
      WHERE o.tenant_id = ${tenantId}::uuid AND o.status = 'SHIPPED'`;

    return {
      ok: shipments.length === 0 && leftovers.length === 0,
      shipmentMismatches: shipments,
      leftoverReservations: leftovers,
    };
  }

  // ---------- actions ----------

  async create(tenantId: string, input: CreateShipmentInput) {
    const carrier = await this.prisma.carrier.findFirst({
      where: { tenantId, code: input.carrierCode, isActive: true },
      select: { id: true },
    });
    const dock = await this.prisma.location.findFirst({
      where: { tenantId, code: input.dockCode, type: LocationType.SHIPPING_DOCK, isActive: true },
      select: { id: true },
    });
    const errors: Record<string, string[]> = {};
    if (!carrier) errors.carrierCode = ['Carrier not found'];
    if (!dock) errors.dockCode = ['Choose an active shipping dock'];
    if (!carrier || !dock) throw new BadRequestException({ message: 'Validation failed', errors });

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Numbering runs one at a time per company, so two shipments never share a number.
        await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

        const taken = await tx.shipment.findFirst({
          where: { dockId: dock.id, status: ShipmentStatus.OPEN },
          select: { number: true },
        });
        if (taken) clash('dockCode', `This dock already has an open shipment (${taken.number})`);

        const [row] = await tx.$queryRaw<{ next: number }[]>`
          SELECT COALESCE(MAX(SUBSTRING(number FROM 4)::int), 800) + 1 AS next
          FROM shipments
          WHERE tenant_id = ${tenantId}::uuid AND number ~ '^SH-[0-9]+$'`;

        return tx.shipment.create({
          data: {
            tenantId,
            number: `SH-${Number(row.next)}`,
            carrierId: carrier.id,
            dockId: dock.id,
          },
          select: { id: true, number: true },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        clash('dockCode', 'This dock already has an open shipment');
      }
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async addOrder(tenantId: string, id: string, orderId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Always lock the shipment first, then the order, so nothing can deadlock.
        await this.lockOpenShipment(tx, tenantId, id);

        const rows = await tx.$queryRaw<{ status: string; shipment_id: string | null }[]>`
          SELECT status::text AS status, shipment_id::text AS shipment_id FROM sales_orders
          WHERE id = ${orderId}::uuid AND tenant_id = ${tenantId}::uuid
          FOR UPDATE`;
        if (rows.length === 0) fail('orderId', 'Order not found');
        if (rows[0].status !== OrderStatus.PACKED) {
          fail('orderId', 'Only fully packed orders can be added');
        }
        if (rows[0].shipment_id) clash('orderId', 'This order is already on a shipment');

        const cartons = await tx.carton.count({ where: { salesOrderId: orderId } });
        if (cartons === 0) fail('orderId', 'This order has no cartons');

        await tx.salesOrder.update({ where: { id: orderId }, data: { shipmentId: id } });
        return { added: true };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async removeOrder(tenantId: string, id: string, orderId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockOpenShipment(tx, tenantId, id);
        const changed = await tx.salesOrder.updateMany({
          where: { id: orderId, tenantId, shipmentId: id },
          data: { shipmentId: null },
        });
        if (changed.count === 0) throw new NotFoundException('That order is not on this shipment');
        await tx.carton.updateMany({ where: { salesOrderId: orderId }, data: { loadedAt: null } });
        return { removed: true };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async setLoaded(tenantId: string, id: string, code: string, loaded: boolean) {
    const m = /^(SO-\d+)-C(\d+)$/.exec(code);
    if (!m) fail('code', 'That is not a carton label. Labels look like SO-5001-C1');

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockOpenShipment(tx, tenantId, id);

        const carton = await tx.carton.findFirst({
          where: { tenantId, number: Number(m[2]), salesOrder: { number: m[1], shipmentId: id } },
          select: { id: true, loadedAt: true },
        });
        if (!carton) fail('code', `${code} is not on this shipment`);
        if (loaded && carton.loadedAt) clash('code', `${code} is already loaded`);
        if (!loaded && !carton.loadedAt) clash('code', `${code} is not loaded`);

        await tx.carton.update({
          where: { id: carton.id },
          data: { loadedAt: loaded ? new Date() : null },
        });

        const all = await tx.carton.findMany({
          where: { salesOrder: { shipmentId: id } },
          select: { loadedAt: true },
        });
        return {
          code,
          loaded,
          cartons: all.length,
          loadedCount: all.filter((c) => c.loadedAt !== null).length,
        };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async ship(tenantId: string, userId: string, id: string, input: ShipInput) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const shipment = await this.lockOpenShipment(tx, tenantId, id);

          // Lock this shipment's orders in a fixed order.
          const locked = await tx.$queryRaw<{ id: string; number: string; status: string }[]>`
            SELECT id, number, status::text AS status FROM sales_orders
            WHERE shipment_id = ${id}::uuid
            ORDER BY id
            FOR UPDATE`;
          if (locked.length === 0) fail('shipment', 'Add at least one order before shipping');
          const notPacked = locked.filter((o) => o.status !== OrderStatus.PACKED);
          if (notPacked.length > 0) clash('shipment', `${notPacked[0].number} is no longer packed`);

          const unloaded = await tx.carton.count({
            where: { salesOrder: { shipmentId: id }, loadedAt: null },
          });
          if (unloaded > 0) {
            clash('shipment', `${unloaded} ${unloaded === 1 ? 'carton is' : 'cartons are'} not loaded yet`);
          }

          const orderIds = locked.map((o) => o.id);
          const lines = await tx.salesOrderLine.findMany({
            where: { salesOrderId: { in: orderIds } },
            select: {
              id: true,
              orderedQty: true,
              salesOrder: { select: { number: true } },
              item: { select: { sku: true } },
            },
          });
          const allocations = await tx.allocation.findMany({
            where: { orderLine: { salesOrderId: { in: orderIds } } },
            orderBy: { balanceId: 'asc' },
            select: {
              quantity: true,
              orderLineId: true,
              balanceId: true,
              balance: { select: { itemId: true, lot: true, status: true, locationId: true } },
            },
          });

          // Every ordered unit must still be reserved, or something went wrong earlier.
          const reserved = new Map<string, number>();
          for (const a of allocations) {
            reserved.set(a.orderLineId, (reserved.get(a.orderLineId) ?? 0) + a.quantity);
          }
          for (const l of lines) {
            if ((reserved.get(l.id) ?? 0) !== l.orderedQty) {
              clash(
                'shipment',
                `Reserved stock for ${l.item.sku} on ${l.salesOrder.number} does not match the order. Ask a supervisor to review.`,
              );
            }
          }

          for (const a of allocations) {
            // Give the reservation back, then take the stock out through the ledger.
            const released = await tx.$executeRaw`
              UPDATE inventory_balances
              SET allocated_quantity = allocated_quantity - ${a.quantity}::int, updated_at = now()
              WHERE id = ${a.balanceId}::uuid AND allocated_quantity >= ${a.quantity}::int`;
            if (released === 0) {
              clash('shipment', 'A stock reservation is missing. Ask a supervisor to review.');
            }
            await this.inventory.post(tx, {
              tenantId,
              userId,
              type: MovementType.SHIPMENT,
              itemId: a.balance.itemId,
              lot: a.balance.lot,
              quantity: a.quantity,
              from: { locationId: a.balance.locationId, status: a.balance.status },
              reference: shipment.number,
            });
          }

          await tx.allocation.deleteMany({
            where: { orderLine: { salesOrderId: { in: orderIds } } },
          });
          await tx.salesOrderLine.updateMany({
            where: { salesOrderId: { in: orderIds } },
            data: { allocatedQty: 0 },
          });
          await tx.salesOrder.updateMany({
            where: { id: { in: orderIds } },
            data: { status: OrderStatus.SHIPPED },
          });
          await tx.shipment.update({
            where: { id },
            data: {
              status: ShipmentStatus.SHIPPED,
              shippedAt: new Date(),
              shippedById: userId,
              trackingRef: input.trackingRef,
            },
          });

          return {
            number: shipment.number,
            orders: orderIds.length,
            units: allocations.reduce((n, a) => n + a.quantity, 0),
          };
        },
        { timeout: 30000, maxWait: 10000 },
      );
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async cancel(tenantId: string, id: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockOpenShipment(tx, tenantId, id);
        await tx.carton.updateMany({
          where: { salesOrder: { shipmentId: id } },
          data: { loadedAt: null },
        });
        await tx.salesOrder.updateMany({ where: { shipmentId: id }, data: { shipmentId: null } });
        await tx.shipment.update({ where: { id }, data: { status: ShipmentStatus.CANCELLED } });
        return { cancelled: true };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }
}
