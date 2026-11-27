import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const reasons = [
  { code: 'INITIAL_LOAD', description: 'Initial stock load' },
  { code: 'COUNT_CORRECTION', description: 'Cycle count correction' },
  { code: 'FOUND', description: 'Stock found' },
  { code: 'LOST', description: 'Stock lost or missing' },
  { code: 'DAMAGED', description: 'Damaged goods' },
  { code: 'EXPIRED', description: 'Expired stock' },
  { code: 'QUALITY_HOLD', description: 'Placed on quality hold' },
  { code: 'RELEASE_HOLD', description: 'Released from hold' },
];

async function main() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } });

  for (const r of reasons) {
    await prisma.reasonCode.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: r.code } },
      update: { description: r.description },
      create: { tenantId: tenant.id, ...r },
    });
  }

  console.log(`Seeded ${reasons.length} reason codes.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());