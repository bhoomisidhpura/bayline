import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const customers = [
  { code: 'ACME', name: 'Acme Retail' },
  { code: 'BLUEDOOR', name: 'Blue Door Cafe' },
  { code: 'ORBIT', name: 'Orbit Stores' },
  { code: 'PINE', name: 'Pine & Co' },
];

const orders: { number: string; customer: string; day: number; lines: [string, number][] }[] = [
  { number: 'SO-5001', customer: 'ACME', day: 0, lines: [['WIDGET-002', 10], ['MUG-WHT', 6], ['TSHIRT-BLK-M', 20]] },
  { number: 'SO-5002', customer: 'BLUEDOOR', day: 0, lines: [['COFFEE-1KG', 12], ['MUG-WHT', 12]] },
  { number: 'SO-5003', customer: 'ORBIT', day: 1, lines: [['CABLE-USBC-1M', 30], ['LABEL-4X6', 24], ['BOLT-M8-50', 100]] },
  { number: 'SO-5004', customer: 'PINE', day: 1, lines: [['PROTEIN-2LB', 6], ['VITAMIN-C-100', 12]] },
  { number: 'SO-5005', customer: 'ACME', day: 2, lines: [['BOLT-M8-50', 600]] },
];

async function main() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } });

  for (const c of customers) {
    await prisma.customer.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: c.code } },
      update: { name: c.name },
      create: { tenantId: tenant.id, ...c },
    });
  }

  const now = new Date();
  let created = 0;
  for (const o of orders) {
    const exists = await prisma.salesOrder.findUnique({
      where: { tenantId_number: { tenantId: tenant.id, number: o.number } },
      select: { id: true },
    });
    if (exists) continue;

    const customer = await prisma.customer.findUniqueOrThrow({
      where: { tenantId_code: { tenantId: tenant.id, code: o.customer } },
    });
    const lines: { itemId: string; orderedQty: number }[] = [];
    for (const [sku, qty] of o.lines) {
      const item = await prisma.item.findUniqueOrThrow({
        where: { tenantId_sku: { tenantId: tenant.id, sku } },
      });
      lines.push({ itemId: item.id, orderedQty: qty });
    }

    await prisma.salesOrder.create({
      data: {
        tenantId: tenant.id,
        number: o.number,
        customerId: customer.id,
        dueDate: new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + o.day)),
        lines: { create: lines },
      },
    });
    created++;
  }

  console.log(`Seeded ${customers.length} customers and ${created} new orders.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
