import { InventoryStatus, MovementType, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type Row = {
  sku: string;
  loc: string;
  qty: number;
  lot?: string;
  status?: InventoryStatus;
  reason?: string;
};

// Every row is a distinct (item, location, lot, status), so each becomes one balance and one movement.
const rows: Row[] = [
  { sku: 'WIDGET-002', loc: 'A-02-1', qty: 80 },
  { sku: 'BOLT-M8-50', loc: 'A-02-2', qty: 400 },
  { sku: 'CABLE-USBC-1M', loc: 'A-02-3', qty: 120 },
  { sku: 'CABLE-USBC-1M', loc: 'P-04-1', qty: 30 },
  { sku: 'TSHIRT-BLK-M', loc: 'A-03-1', qty: 200 },
  { sku: 'TSHIRT-BLK-M', loc: 'P-03-1', qty: 40 },
  { sku: 'MUG-WHT', loc: 'A-03-2', qty: 96 },
  { sku: 'MUG-WHT', loc: 'P-02-1', qty: 12 },
  { sku: 'MUG-WHT', loc: 'A-03-2', qty: 3, status: InventoryStatus.DAMAGED, reason: 'DAMAGED' },
  { sku: 'COFFEE-1KG', loc: 'A-03-3', qty: 60, lot: 'LOT-2026-A' },
  { sku: 'COFFEE-1KG', loc: 'B-01-1', qty: 40, lot: 'LOT-2026-B' },
  { sku: 'PROTEIN-2LB', loc: 'B-01-2', qty: 48, lot: 'LOT-2026-A' },
  { sku: 'VITAMIN-C-100', loc: 'B-01-3', qty: 72, lot: 'LOT-2026-C' },
  { sku: 'LABEL-4X6', loc: 'B-02-1', qty: 150 },
  { sku: 'WIDGET-001', loc: 'B-02-2', qty: 100 },
  { sku: 'WIDGET-001', loc: 'P-01-1', qty: 24 },
  { sku: 'WIDGET-001', loc: 'B-02-2', qty: 8, status: InventoryStatus.HOLD, reason: 'QUALITY_HOLD' },
];

async function main() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } });

  const existing = await prisma.inventoryMovement.count({ where: { tenantId: tenant.id } });
  if (existing > 0) {
    console.log(`Stock already exists (${existing} movements). Run "pnpm demo:reset" to start clean. Nothing changed.`);
    return;
  }

  const admin = await prisma.user.findUniqueOrThrow({
    where: { tenantId_email: { tenantId: tenant.id, email: 'admin@demo.test' } },
  });
  const items = new Map(
    (await prisma.item.findMany({ where: { tenantId: tenant.id }, select: { id: true, sku: true } })).map((i) => [i.sku, i.id]),
  );
  const locations = new Map(
    (await prisma.location.findMany({ where: { tenantId: tenant.id }, select: { id: true, code: true } })).map((l) => [l.code, l.id]),
  );

  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const itemId = items.get(r.sku);
      const locationId = locations.get(r.loc);
      if (!itemId) throw new Error(`Item ${r.sku} is missing. Run "pnpm db:seed" first.`);
      if (!locationId) throw new Error(`Location ${r.loc} is missing. Run "pnpm db:seed" first.`);

      const lot = r.lot ?? '';
      const status = r.status ?? InventoryStatus.AVAILABLE;

      await tx.inventoryBalance.create({
        data: {
          tenantId: tenant.id,
          // Same key format the ledger service uses; the empty slot is reserved for the LPN.
          stockKey: [locationId, itemId, '', lot, status].join('|'),
          locationId,
          itemId,
          lot,
          status,
          quantity: r.qty,
        },
      });
      await tx.inventoryMovement.create({
        data: {
          tenantId: tenant.id,
          type: MovementType.ADJUSTMENT,
          itemId,
          lot,
          quantity: r.qty,
          toLocationId: locationId,
          toStatus: status,
          reasonCode: r.reason ?? 'INITIAL_LOAD',
          note: 'Demo starting stock',
          userId: admin.id,
        },
      });
    }
  });

  // One order is already overdue, so the dashboard has something to flag.
  const now = new Date();
  const yesterday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  await prisma.salesOrder.updateMany({
    where: { tenantId: tenant.id, number: 'SO-5004' },
    data: { dueDate: yesterday },
  });

  console.log(`Loaded ${rows.length} stock lines.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
