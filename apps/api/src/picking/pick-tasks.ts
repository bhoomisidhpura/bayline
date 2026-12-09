import { LocationType, Prisma, TaskStatus, TaskType } from '@prisma/client';

/**
 * Creates one pick task for every reservation of an order. Does nothing if the order
 * already has pick tasks, so it is safe to call more than once.
 */
export async function createPickTasks(
  tx: Prisma.TransactionClient,
  tenantId: string,
  orderId: string,
): Promise<number> {
  const existing = await tx.task.count({
    where: { tenantId, type: TaskType.PICK, salesOrderId: orderId },
  });
  if (existing > 0) return 0;

  const allocations = await tx.allocation.findMany({
    where: { orderLine: { salesOrderId: orderId } },
    orderBy: { id: 'asc' },
    select: {
      quantity: true,
      orderLineId: true,
      balance: { select: { itemId: true, lot: true, status: true, locationId: true } },
    },
  });
  if (allocations.length === 0) return 0;

  // The pack station with the fewest open pick tasks gets this order.
  const stations = await tx.location.findMany({
    where: { tenantId, type: LocationType.PACK_STATION, isActive: true },
    orderBy: { code: 'asc' },
    select: { id: true },
  });
  let stationId: string | null = null;
  if (stations.length > 0) {
    const loads = await tx.task.groupBy({
      by: ['suggestedLocationId'],
      where: {
        tenantId,
        type: TaskType.PICK,
        status: TaskStatus.OPEN,
        suggestedLocationId: { in: stations.map((s) => s.id) },
      },
      _count: true,
    });
    const load = new Map<string | null, number>(
      loads.map((l) => [l.suggestedLocationId, l._count] as [string | null, number]),
    );
    stationId = stations.reduce(
      (best, s) => ((load.get(s.id) ?? 0) < (load.get(best.id) ?? 0) ? s : best),
      stations[0],
    ).id;
  }

  await tx.task.createMany({
    data: allocations.map((a) => ({
      tenantId,
      type: TaskType.PICK,
      itemId: a.balance.itemId,
      lot: a.balance.lot,
      stockStatus: a.balance.status,
      plannedQuantity: a.quantity,
      quantity: a.quantity,
      fromLocationId: a.balance.locationId,
      suggestedLocationId: stationId,
      salesOrderId: orderId,
      orderLineId: a.orderLineId,
    })),
  });
  return allocations.length;
}

export async function cancelPickTasks(tx: Prisma.TransactionClient, orderId: string) {
  await tx.task.updateMany({
    where: { salesOrderId: orderId, type: TaskType.PICK, status: TaskStatus.OPEN },
    data: { status: TaskStatus.CANCELLED },
  });
}
