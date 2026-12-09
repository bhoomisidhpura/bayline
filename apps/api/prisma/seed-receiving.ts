import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const suppliers = [
  { code: 'NORTHWIND', name: 'Northwind Supply' },
  { code: 'HARBOR', name: 'Harbor Goods' },
  { code: 'METRO', name: 'Metro Electronics' },
];

const orders: { number: string; supplier: string; day: number; lines: [string, number][] }[] = [
  { number: 'PO-1042', supplier: 'NORTHWIND', day: 0, lines: [['WIDGET-001', 120], ['BOLT-M8-50', 400], ['MUG-WHT', 96]] },
  { number: 'PO-1043', supplier: 'HARBOR', day: 0, lines: [['COFFEE-1KG', 60], ['PROTEIN-2LB', 48]] },
  { number: 'PO-1044', supplier: 'METRO', day: 1, lines: [['CABLE-USBC-1M', 200]] },
  { number: 'PO-1045', supplier: 'HARBOR', day: 2, lines: [['VITAMIN-C-100', 72], ['LABEL-4X6', 150]] },
];

async function main() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } });

  for (const s of suppliers) {
    await prisma.supplier.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: s.code } },
      update: { name: s.name },
      create: { tenantId: tenant.id, ...s },
    });
  }

  const now = new Date();
  let created = 0;
  for (const o of orders) {
    const exists = await prisma.purchaseOrder.findUnique({
      where: { tenantId_number: { tenantId: tenant.id, number: o.number } },
      select: { id: true },
    });
    if (exists) continue;

    const supplier = await prisma.supplier.findUniqueOrThrow({
      where: { tenantId_code: { tenantId: tenant.id, code: o.supplier } },
    });
    const lines: { itemId: string; orderedQty: number }[] = [];
    for (const [sku, qty] of o.lines) {
      const item = await prisma.item.findUniqueOrThrow({
        where: { tenantId_sku: { tenantId: tenant.id, sku } },
      });
      lines.push({ itemId: item.id, orderedQty: qty });
    }

    await prisma.purchaseOrder.create({
      data: {
        tenantId: tenant.id,
        number: o.number,
        supplierId: supplier.id,
        expectedDate: new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + o.day)),
        lines: { create: lines },
      },
    });
    created++;
  }

  console.log(`Seeded ${suppliers.length} suppliers and ${created} new purchase orders.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
