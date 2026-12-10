import { LocationType, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const carriers = [
  { code: 'NORTHLINE', name: 'Northline Freight' },
  { code: 'SWIFT', name: 'Swift Parcel' },
  { code: 'HARBOR', name: 'Harbor Express' },
];

const docks = ['SHIP-DOCK-02', 'SHIP-DOCK-03', 'SHIP-DOCK-04'];

async function main() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } });

  for (const c of carriers) {
    await prisma.carrier.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: c.code } },
      update: { name: c.name },
      create: { tenantId: tenant.id, ...c },
    });
  }

  const zone = await prisma.zone.findFirstOrThrow({ where: { tenantId: tenant.id, code: 'SHP' } });
  for (const code of docks) {
    await prisma.location.upsert({
      where: { warehouseId_code: { warehouseId: zone.warehouseId, code } },
      update: {},
      create: {
        tenantId: tenant.id,
        warehouseId: zone.warehouseId,
        zoneId: zone.id,
        code,
        type: LocationType.SHIPPING_DOCK,
      },
    });
  }

  console.log(`Seeded ${carriers.length} carriers and ${docks.length} extra dock doors.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
