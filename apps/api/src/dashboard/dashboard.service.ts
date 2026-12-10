import { Injectable } from '@nestjs/common';
import {
  MovementType,
  OrderStatus,
  PoStatus,
  ShipmentStatus,
  TaskStatus,
  TaskType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(tenantId: string) {
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

    const [
      openPos,
      orderGroups,
      late,
      short,
      taskGroups,
      waiting,
      stockRows,
      stocked,
      openShipments,
      readyOrders,
      shippedToday,
      receivedToday,
      shippedUnitsToday,
      tasksDoneToday,
      activity,
    ] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, status: { in: [PoStatus.OPEN, PoStatus.PARTIAL] } },
        select: { lines: { select: { orderedQty: true, receivedQty: true } } },
      }),
      this.prisma.salesOrder.groupBy({
        by: ['status'],
        where: { tenantId },
        _count: { _all: true },
      }),
      this.prisma.salesOrder.count({
        where: {
          tenantId,
          dueDate: { lt: today },
          status: { notIn: [OrderStatus.SHIPPED, OrderStatus.CANCELLED] },
        },
      }),
      // New orders that hold some, but not all, of their stock.
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM (
          SELECT o.id
          FROM sales_orders o
          JOIN sales_order_lines l ON l.sales_order_id = o.id
          WHERE o.tenant_id = ${tenantId}::uuid AND o.status = 'NEW'
          GROUP BY o.id
          HAVING SUM(l.allocated_qty) > 0 AND SUM(l.allocated_qty) < SUM(l.ordered_qty)
        ) s`,
      this.prisma.task.groupBy({
        by: ['type'],
        where: { tenantId, status: TaskStatus.OPEN },
        _count: { _all: true },
        _sum: { quantity: true },
      }),
      // Units on receiving docks that no open putaway task covers yet.
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT COALESCE(SUM(GREATEST(b.quantity - COALESCE(t.qty, 0), 0)), 0)::int AS n
        FROM inventory_balances b
        JOIN locations l ON l.id = b.location_id AND l.type = 'RECEIVING_DOCK'
        LEFT JOIN (
          SELECT from_location_id, item_id, lot, SUM(quantity)::int AS qty
          FROM tasks
          WHERE tenant_id = ${tenantId}::uuid AND type = 'PUTAWAY' AND status = 'OPEN'
          GROUP BY from_location_id, item_id, lot
        ) t ON t.from_location_id = b.location_id AND t.item_id = b.item_id AND t.lot = b.lot
        WHERE b.tenant_id = ${tenantId}::uuid AND b.status = 'AVAILABLE'`,
      this.prisma.$queryRaw<{ status: string; qty: number; reserved: number }[]>`
        SELECT status::text AS status,
               COALESCE(SUM(quantity), 0)::int AS qty,
               COALESCE(SUM(allocated_quantity), 0)::int AS reserved
        FROM inventory_balances
        WHERE tenant_id = ${tenantId}::uuid AND quantity > 0
        GROUP BY status`,
      this.prisma.inventoryBalance.findMany({
        where: { tenantId, quantity: { gt: 0 } },
        distinct: ['itemId'],
        select: { itemId: true },
      }),
      this.prisma.shipment.count({ where: { tenantId, status: ShipmentStatus.OPEN } }),
      this.prisma.salesOrder.count({
        where: { tenantId, status: OrderStatus.PACKED, shipmentId: null },
      }),
      this.prisma.shipment.count({
        where: { tenantId, status: ShipmentStatus.SHIPPED, shippedAt: { gte: startOfDay } },
      }),
      this.prisma.inventoryMovement.aggregate({
        where: { tenantId, type: MovementType.RECEIPT, createdAt: { gte: startOfDay } },
        _sum: { quantity: true },
      }),
      this.prisma.inventoryMovement.aggregate({
        where: { tenantId, type: MovementType.SHIPMENT, createdAt: { gte: startOfDay } },
        _sum: { quantity: true },
      }),
      this.prisma.task.count({
        where: { tenantId, status: TaskStatus.DONE, completedAt: { gte: startOfDay } },
      }),
      this.prisma.inventoryMovement.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: {
          id: true,
          type: true,
          quantity: true,
          lot: true,
          reference: true,
          reasonCode: true,
          createdAt: true,
          item: { select: { sku: true, name: true } },
          fromLocation: { select: { code: true } },
          toLocation: { select: { code: true } },
          user: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);

    const byStatus: Record<string, number> = {};
    for (const s of Object.values(OrderStatus)) byStatus[s] = 0;
    for (const g of orderGroups) byStatus[g.status] = g._count._all;
    const active = Object.entries(byStatus)
      .filter(([s]) => s !== OrderStatus.SHIPPED && s !== OrderStatus.CANCELLED)
      .reduce((n, [, v]) => n + v, 0);

    const taskOf = (type: TaskType) => {
      const g = taskGroups.find((t) => t.type === type);
      return { openTasks: g?._count._all ?? 0, openUnits: g?._sum.quantity ?? 0 };
    };

    const stockBy: Record<string, number> = { AVAILABLE: 0, HOLD: 0, DAMAGED: 0, QUARANTINE: 0 };
    let reserved = 0;
    for (const r of stockRows) {
      stockBy[r.status] = r.qty;
      reserved += r.reserved;
    }

    return {
      generatedAt: now.toISOString(),
      flow: {
        receiving: {
          openOrders: openPos.length,
          unitsExpected: openPos.reduce(
            (n, po) => n + po.lines.reduce((m, l) => m + (l.orderedQty - l.receivedQty), 0),
            0,
          ),
        },
        putaway: { ...taskOf(TaskType.PUTAWAY), waitingUnits: waiting[0]?.n ?? 0 },
        orders: { byStatus, active, late, short: short[0]?.n ?? 0 },
        picking: taskOf(TaskType.PICK),
        packing: { waiting: byStatus[OrderStatus.PICKED] ?? 0 },
        shipping: { openShipments, readyOrders },
      },
      stock: {
        onHand: Object.values(stockBy).reduce((n, v) => n + v, 0),
        reserved,
        skus: stocked.length,
        byStatus: stockBy,
      },
      today: {
        receivedUnits: receivedToday._sum.quantity ?? 0,
        shippedUnits: shippedUnitsToday._sum.quantity ?? 0,
        shipmentsShipped: shippedToday,
        tasksDone: tasksDoneToday,
      },
      activity,
    };
  }
}
