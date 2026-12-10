import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CountStatus, InventoryStatus, MovementType, Prisma } from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ApproveInput,
  CreateCountInput,
  ExtraLineInput,
  SaveLinesInput,
} from './counts.schema.js';

export type CountQuery = { status?: string };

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
    errors: { count: ['The warehouse is busy right now. Please try again.'] },
  });
}

// Same key format the ledger uses; the empty slot is reserved for the LPN.
function stockKey(locationId: string, itemId: string, lot: string, status: string) {
  return [locationId, itemId, '', lot, status].join('|');
}

@Injectable()
export class CountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  private async lockCount(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const rows = await tx.$queryRaw<{ status: string; number: string }[]>`
      SELECT status::text AS status, number FROM cycle_counts
      WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
      FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Count not found');
    return rows[0];
  }

  // ---------- reading ----------

  async list(tenantId: string, query: CountQuery, canReview: boolean) {
    const filter = query.status === 'done' ? 'done' : query.status === 'all' ? 'all' : 'active';
    const statuses =
      filter === 'active'
        ? [CountStatus.OPEN, CountStatus.SUBMITTED]
        : filter === 'done'
          ? [CountStatus.COMPLETED, CountStatus.CANCELLED]
          : Object.values(CountStatus);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [rows, open, awaiting, doneToday] = await Promise.all([
      this.prisma.cycleCount.findMany({
        where: { tenantId, status: { in: statuses } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          number: true,
          status: true,
          note: true,
          createdAt: true,
          submittedAt: true,
          completedAt: true,
          createdBy: { select: { firstName: true, lastName: true } },
          _count: { select: { locations: true } },
          lines: { select: { countedQty: true, expectedQty: true } },
        },
      }),
      this.prisma.cycleCount.count({ where: { tenantId, status: CountStatus.OPEN } }),
      this.prisma.cycleCount.count({ where: { tenantId, status: CountStatus.SUBMITTED } }),
      this.prisma.cycleCount.count({
        where: { tenantId, status: CountStatus.COMPLETED, completedAt: { gte: startOfDay } },
      }),
    ]);

    const data = rows.map(({ lines, _count, ...c }) => {
      const showVariance =
        canReview && (c.status === CountStatus.SUBMITTED || c.status === CountStatus.COMPLETED);
      return {
        ...c,
        locations: _count.locations,
        lines: lines.length,
        counted: lines.filter((l) => l.countedQty !== null).length,
        ...(showVariance
          ? {
              varianceLines: lines.filter(
                (l) => l.countedQty !== null && l.expectedQty !== null && l.countedQty !== l.expectedQty,
              ).length,
            }
          : {}),
      };
    });

    return { summary: { open, awaitingReview: awaiting, completedToday: doneToday }, data };
  }

  async detail(tenantId: string, id: string, canReview: boolean) {
    const c = await this.prisma.cycleCount.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        number: true,
        status: true,
        note: true,
        reasonCode: true,
        createdAt: true,
        submittedAt: true,
        completedAt: true,
        createdBy: { select: { firstName: true, lastName: true } },
        completedBy: { select: { firstName: true, lastName: true } },
        locations: { select: { location: { select: { code: true } } } },
        lines: {
          orderBy: [{ location: { code: 'asc' } }, { item: { sku: 'asc' } }, { lot: 'asc' }],
          select: {
            id: true,
            lot: true,
            status: true,
            isExtra: true,
            countedQty: true,
            expectedQty: true,
            location: { select: { code: true } },
            item: { select: { sku: true, name: true, baseUom: true, isLotTracked: true } },
          },
        },
      },
    });
    if (!c) throw new NotFoundException('Count not found');

    // Counters never see the system quantity. Reviewers see it once the count is submitted.
    const review =
      canReview && (c.status === CountStatus.SUBMITTED || c.status === CountStatus.COMPLETED);

    const deltas = c.lines.map((l) =>
      l.countedQty !== null && l.expectedQty !== null ? l.countedQty - l.expectedQty : 0,
    );

    const lines = c.lines.map(({ expectedQty, ...l }) =>
      review
        ? {
            ...l,
            expectedQty,
            variance:
              expectedQty !== null && l.countedQty !== null ? l.countedQty - expectedQty : null,
          }
        : l,
    );

    const { locations, lines: _unused, ...rest } = c;
    void _unused;
    return {
      ...rest,
      locations: locations.map((l) => l.location.code).sort(),
      review,
      lines,
      totals: {
        lines: c.lines.length,
        counted: c.lines.filter((l) => l.countedQty !== null).length,
        ...(review
          ? {
              varianceLines: deltas.filter((d) => d !== 0).length,
              unitsUp: deltas.filter((d) => d > 0).reduce((n, d) => n + d, 0),
              unitsDown: deltas.filter((d) => d < 0).reduce((n, d) => n - d, 0),
            }
          : {}),
      },
    };
  }

  /** Checks that every completed count's adjustments add up to its variances. */
  async check(tenantId: string) {
    const mismatches = await this.prisma.$queryRaw<
      { number: string; variance: number; adjusted: number }[]
    >`
      SELECT c.number,
             COALESCE(v.net, 0)::int AS variance,
             COALESCE(m.net, 0)::int AS adjusted
      FROM cycle_counts c
      LEFT JOIN (
        SELECT count_id, SUM(counted_qty - expected_qty) AS net
        FROM cycle_count_lines GROUP BY count_id
      ) v ON v.count_id = c.id
      LEFT JOIN (
        SELECT reference,
               SUM(CASE WHEN to_location_id IS NOT NULL THEN quantity ELSE -quantity END) AS net
        FROM inventory_movements
        WHERE tenant_id = ${tenantId}::uuid AND type = 'ADJUSTMENT'
        GROUP BY reference
      ) m ON m.reference = c.number
      WHERE c.tenant_id = ${tenantId}::uuid AND c.status = 'COMPLETED'
        AND COALESCE(v.net, 0) <> COALESCE(m.net, 0)`;
    return { ok: mismatches.length === 0, mismatches };
  }

  // ---------- actions ----------

  async create(tenantId: string, userId: string, input: CreateCountInput) {
    let locations: { id: string; code: string }[];
    if (input.zoneCode) {
      locations = await this.prisma.location.findMany({
        where: { tenantId, isActive: true, zone: { code: input.zoneCode } },
        orderBy: { code: 'asc' },
        select: { id: true, code: true },
      });
      if (locations.length === 0) fail('zoneCode', 'No active locations found in that zone');
    } else {
      const codes = [...new Set(input.locationCodes ?? [])];
      locations = await this.prisma.location.findMany({
        where: { tenantId, isActive: true, code: { in: codes } },
        orderBy: { code: 'asc' },
        select: { id: true, code: true },
      });
      const known = new Set(locations.map((l) => l.code));
      const missing = codes.filter((c) => !known.has(c));
      if (missing.length > 0) fail('locationCodes', `Unknown or inactive: ${missing.join(', ')}`);
    }
    const field = input.zoneCode ? 'zoneCode' : 'locationCodes';
    const ids = locations.map((l) => l.id);

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Numbering and the overlap check run one at a time per company.
        await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

        const taken = await tx.cycleCountLocation.findMany({
          where: {
            locationId: { in: ids },
            count: { tenantId, status: { in: [CountStatus.OPEN, CountStatus.SUBMITTED] } },
          },
          select: { location: { select: { code: true } }, count: { select: { number: true } } },
        });
        if (taken.length > 0) {
          const first = taken[0];
          clash(
            field,
            `${first.location.code} is already in open count ${first.count.number}` +
              (taken.length > 1 ? ` (and ${taken.length - 1} more)` : ''),
          );
        }

        const [row] = await tx.$queryRaw<{ next: number }[]>`
          SELECT COALESCE(MAX(SUBSTRING(number FROM 4)::int), 1000) + 1 AS next
          FROM cycle_counts
          WHERE tenant_id = ${tenantId}::uuid AND number ~ '^CC-[0-9]+$'`;

        const count = await tx.cycleCount.create({
          data: {
            tenantId,
            number: `CC-${Number(row.next)}`,
            note: input.note,
            createdById: userId,
            locations: { create: ids.map((locationId) => ({ locationId })) },
          },
          select: { id: true, number: true },
        });

        const balances = await tx.inventoryBalance.findMany({
          where: { tenantId, locationId: { in: ids }, quantity: { gt: 0 } },
          select: { locationId: true, itemId: true, lot: true, status: true },
        });
        if (balances.length > 0) {
          await tx.cycleCountLine.createMany({
            data: balances.map((b) => ({ countId: count.id, ...b })),
          });
        }
        return { ...count, locations: ids.length, lines: balances.length };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async saveLines(tenantId: string, id: string, input: SaveLinesInput) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await this.lockCount(tx, tenantId, id);
        if (c.status !== CountStatus.OPEN) clash('count', 'This count is no longer open for counting');

        for (const l of input.lines) {
          const r = await tx.cycleCountLine.updateMany({
            where: { id: l.lineId, countId: id },
            data: { countedQty: l.quantity },
          });
          if (r.count === 0) fail('lines', 'A line does not belong to this count');
        }
        return { saved: input.lines.length };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async addExtra(tenantId: string, id: string, input: ExtraLineInput) {
    const item = await this.prisma.item.findFirst({
      where: { tenantId, sku: input.sku },
      select: { id: true, isLotTracked: true, isSerialTracked: true },
    });
    if (!item) fail('sku', 'Item not found');
    if (item.isSerialTracked) fail('sku', 'Serial-tracked items are not supported yet');
    if (item.isLotTracked && !input.lot) fail('lot', 'Lot is required for this item');
    if (!item.isLotTracked && input.lot) fail('lot', 'This item does not use lots');

    const location = await this.prisma.location.findFirst({
      where: { tenantId, code: input.locationCode },
      select: { id: true },
    });
    if (!location) fail('locationCode', 'Location not found');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await this.lockCount(tx, tenantId, id);
        if (c.status !== CountStatus.OPEN) clash('count', 'This count is no longer open for counting');

        const inCount = await tx.cycleCountLocation.findFirst({
          where: { countId: id, locationId: location.id },
          select: { id: true },
        });
        if (!inCount) fail('locationCode', 'That location is not part of this count');

        const existing = await tx.cycleCountLine.findFirst({
          where: {
            countId: id,
            locationId: location.id,
            itemId: item.id,
            lot: input.lot,
            status: input.status,
          },
          select: { id: true },
        });
        if (existing) clash('sku', 'That stock is already on the count sheet. Enter its quantity there.');

        await tx.cycleCountLine.create({
          data: {
            countId: id,
            locationId: location.id,
            itemId: item.id,
            lot: input.lot,
            status: input.status,
            isExtra: true,
            countedQty: input.quantity,
          },
        });
        return { added: true };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        clash('sku', 'That stock is already on the count sheet. Enter its quantity there.');
      }
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async submit(tenantId: string, id: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await this.lockCount(tx, tenantId, id);
        if (c.status !== CountStatus.OPEN) clash('count', 'This count is not open');

        const lines = await tx.cycleCountLine.findMany({ where: { countId: id } });
        const missing = lines.filter((l) => l.countedQty === null).length;
        if (missing > 0) {
          fail('lines', `${missing} ${missing === 1 ? 'line still needs' : 'lines still need'} a count`);
        }

        // The system quantity is recorded now, so reviewers compare against what was there when counting ended.
        const balances = await tx.inventoryBalance.findMany({
          where: { tenantId, locationId: { in: [...new Set(lines.map((l) => l.locationId))] } },
          select: { locationId: true, itemId: true, lot: true, status: true, quantity: true },
        });
        const qty = new Map(
          balances.map((b) => [stockKey(b.locationId, b.itemId, b.lot, b.status), b.quantity]),
        );
        for (const l of lines) {
          await tx.cycleCountLine.update({
            where: { id: l.id },
            data: { expectedQty: qty.get(stockKey(l.locationId, l.itemId, l.lot, l.status)) ?? 0 },
          });
        }
        await tx.cycleCount.update({
          where: { id },
          data: { status: CountStatus.SUBMITTED, submittedAt: new Date() },
        });
        return { submitted: true, lines: lines.length };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async reopen(tenantId: string, id: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await this.lockCount(tx, tenantId, id);
        if (c.status !== CountStatus.SUBMITTED) clash('count', 'Only a submitted count can be sent back');
        await tx.cycleCountLine.updateMany({ where: { countId: id }, data: { expectedQty: null } });
        await tx.cycleCount.update({
          where: { id },
          data: { status: CountStatus.OPEN, submittedAt: null },
        });
        return { reopened: true };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async cancel(tenantId: string, id: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await this.lockCount(tx, tenantId, id);
        if (c.status !== CountStatus.OPEN && c.status !== CountStatus.SUBMITTED) {
          clash('count', 'This count is already finished');
        }
        await tx.cycleCount.update({ where: { id }, data: { status: CountStatus.CANCELLED } });
        return { cancelled: true };
      });
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }

  async approve(tenantId: string, userId: string, id: string, input: ApproveInput) {
    const reason = await this.prisma.reasonCode.findFirst({
      where: { tenantId, code: input.reasonCode, isActive: true },
      select: { id: true },
    });
    if (!reason) fail('reasonCode', 'Unknown reason code');

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const c = await this.lockCount(tx, tenantId, id);
          if (c.status !== CountStatus.SUBMITTED) clash('count', 'This count is not waiting for review');

          const lines = await tx.cycleCountLine.findMany({
            where: { countId: id },
            include: { location: { select: { code: true } }, item: { select: { sku: true } } },
          });

          const work = lines
            .filter((l) => l.countedQty !== null && l.expectedQty !== null && l.countedQty !== l.expectedQty)
            .map((l) => ({
              l,
              key: stockKey(l.locationId, l.itemId, l.lot, l.status),
              delta: l.countedQty! - l.expectedQty!,
            }))
            .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

          // Lock each balance and make sure nothing moved since the count was submitted.
          const problems: string[] = [];
          for (const w of work) {
            const rows = await tx.$queryRaw<{ quantity: number; allocated_quantity: number }[]>`
              SELECT quantity, allocated_quantity FROM inventory_balances
              WHERE tenant_id = ${tenantId}::uuid AND stock_key = ${w.key}
              FOR UPDATE`;
            const current = rows[0]?.quantity ?? 0;
            const reserved = rows[0]?.allocated_quantity ?? 0;
            const label = `${w.l.item.sku}${w.l.lot ? ` (${w.l.lot})` : ''} at ${w.l.location.code}`;

            if (current !== w.l.expectedQty) {
              problems.push(
                `${label}: stock changed from ${w.l.expectedQty} to ${current} since the count was submitted. Send the count back for a recount.`,
              );
            } else if (w.delta < 0 && current - reserved < -w.delta) {
              problems.push(
                `${label}: ${reserved} units are reserved for orders, so the count cannot go below ${reserved}. Sort out those orders first.`,
              );
            }
          }
          if (problems.length > 0) {
            throw new ConflictException({ message: 'Cannot approve', errors: { lines: problems } });
          }

          for (const w of work) {
            const leg = { locationId: w.l.locationId, status: w.l.status };
            await this.inventory.post(tx, {
              tenantId,
              userId,
              type: MovementType.ADJUSTMENT,
              itemId: w.l.itemId,
              lot: w.l.lot,
              quantity: Math.abs(w.delta),
              ...(w.delta > 0 ? { to: leg } : { from: leg }),
              reasonCode: input.reasonCode,
              note: input.note ?? `Cycle count ${c.number}`,
              reference: c.number,
            });
          }

          await tx.cycleCount.update({
            where: { id },
            data: {
              status: CountStatus.COMPLETED,
              completedAt: new Date(),
              completedById: userId,
              reasonCode: input.reasonCode,
            },
          });

          return {
            number: c.number,
            adjusted: work.length,
            unitsUp: work.filter((w) => w.delta > 0).reduce((n, w) => n + w.delta, 0),
            unitsDown: work.filter((w) => w.delta < 0).reduce((n, w) => n - w.delta, 0),
          };
        },
        { timeout: 30000, maxWait: 10000 },
      );
    } catch (e) {
      if (isBusy(e)) busy();
      throw e;
    }
  }
}
