import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryStatus, LocationType, MovementType, PoStatus, Prisma } from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReceiveInput } from './receiving.schema.js';

export type OrderQuery = {
  search?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

@Injectable()
export class ReceivingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async list(tenantId: string, query: OrderQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const search = query.search?.trim();
    const statuses =
      query.status === 'active'
        ? [PoStatus.OPEN, PoStatus.PARTIAL]
        : Object.values(PoStatus).includes(query.status as PoStatus)
          ? [query.status as PoStatus]
          : undefined;

    const where: Prisma.PurchaseOrderWhereInput = {
      tenantId,
      ...(statuses ? { status: { in: statuses } } : {}),
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: 'insensitive' } },
              { supplier: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        orderBy: [{ expectedDate: 'asc' }, { number: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          number: true,
          status: true,
          expectedDate: true,
          supplier: { select: { code: true, name: true } },
          lines: { select: { orderedQty: true, receivedQty: true } },
        },
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    const data = rows.map(({ lines, ...po }) => ({
      ...po,
      lineCount: lines.length,
      ordered: lines.reduce((n, l) => n + l.orderedQty, 0),
      received: lines.reduce((n, l) => n + l.receivedQty, 0),
    }));

    return { data, total, page, pageSize };
  }

  async detail(tenantId: string, id: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        number: true,
        status: true,
        expectedDate: true,
        supplier: { select: { code: true, name: true } },
        lines: {
          orderBy: { item: { sku: 'asc' } },
          select: {
            id: true,
            orderedQty: true,
            receivedQty: true,
            item: {
              select: {
                sku: true,
                name: true,
                baseUom: true,
                isLotTracked: true,
                isSerialTracked: true,
                isActive: true,
              },
            },
          },
        },
      },
    });
    if (!po) throw new NotFoundException('Order not found');

    const receipts = await this.prisma.inventoryMovement.findMany({
      where: { tenantId, type: MovementType.RECEIPT, reference: po.number },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        createdAt: true,
        quantity: true,
        lot: true,
        item: { select: { sku: true } },
        toLocation: { select: { code: true } },
        user: { select: { firstName: true, lastName: true } },
      },
    });

    return { ...po, receipts };
  }

  async receive(tenantId: string, userId: string, id: string, input: ReceiveInput) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: { lines: { include: { item: true } } },
    });
    if (!po) throw new NotFoundException('Order not found');

    if (po.status === PoStatus.CANCELLED || po.status === PoStatus.RECEIVED) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: {
          lines: [
            po.status === PoStatus.CANCELLED
              ? 'This order is cancelled'
              : 'This order is already fully received',
          ],
        },
      });
    }

    const dock = await this.prisma.location.findFirst({
      where: { tenantId, code: input.locationCode, type: LocationType.RECEIVING_DOCK, isActive: true },
      select: { id: true },
    });

    const errors: Record<string, string[]> = {};
    if (!dock) errors.locationCode = ['Choose an active receiving dock'];

    const byId = new Map(po.lines.map((l) => [l.id, l]));
    for (const l of input.lines) {
      const line = byId.get(l.lineId);
      if (!line) {
        errors.lines = ['A line does not belong to this order'];
        continue;
      }
      const key = `line_${l.lineId}`;
      const it = line.item;
      if (!it.isActive) errors[key] = ['Item is inactive'];
      else if (it.isSerialTracked) errors[key] = ['Serial-tracked items cannot be received yet'];
      else if (it.isLotTracked && !l.lot) errors[key] = ['Lot is required for this item'];
      else if (!it.isLotTracked && l.lot) errors[key] = ['This item does not use lots'];
    }
    if (!dock || Object.keys(errors).length > 0) {
      throw new BadRequestException({ message: 'Validation failed', errors });
    }

    // One global order (item, then lot), so concurrent receipts never lock rows in opposite orders.
    const ordered = [...input.lines].sort((a, b) => {
      const ia = byId.get(a.lineId)!.itemId;
      const ib = byId.get(b.lineId)!.itemId;
      if (ia !== ib) return ia < ib ? -1 : 1;
      return a.lot < b.lot ? -1 : a.lot > b.lot ? 1 : 0;
    });

    await this.prisma.$transaction(async (tx) => {
      // Receipts on the same order run one at a time, so the order status is always computed correctly.
      await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${id}::uuid FOR UPDATE`;

      for (const l of ordered) {
        const line = byId.get(l.lineId)!;

        // One atomic statement: succeeds only while the line still has room.
        const changed = await tx.$executeRaw`
          UPDATE purchase_order_lines
          SET received_qty = received_qty + ${l.quantity}::int
          WHERE id = ${l.lineId}::uuid
            AND received_qty + ${l.quantity}::int <= ordered_qty`;
        if (changed === 0) {
          const fresh = await tx.purchaseOrderLine.findUnique({
            where: { id: l.lineId },
            select: { orderedQty: true, receivedQty: true },
          });
          const left = fresh ? fresh.orderedQty - fresh.receivedQty : 0;
          throw new ConflictException({
            message: 'Too many units',
            errors: {
              [`line_${l.lineId}`]: [left > 0 ? `Only ${left} left to receive` : 'Nothing left to receive'],
            },
          });
        }

        await this.inventory.post(tx, {
          tenantId,
          userId,
          type: MovementType.RECEIPT,
          itemId: line.itemId,
          lot: l.lot,
          quantity: l.quantity,
          to: { locationId: dock.id, status: InventoryStatus.AVAILABLE },
          reference: po.number,
        });
      }

      const lines = await tx.purchaseOrderLine.findMany({
        where: { purchaseOrderId: id },
        select: { orderedQty: true, receivedQty: true },
      });
      const all = lines.every((x) => x.receivedQty >= x.orderedQty);
      const any = lines.some((x) => x.receivedQty > 0);
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: all ? PoStatus.RECEIVED : any ? PoStatus.PARTIAL : PoStatus.OPEN },
      });
    });

    return this.detail(tenantId, id);
  }
}
