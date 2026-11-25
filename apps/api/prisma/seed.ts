import { PrismaClient, ZoneType, LocationType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo' },
    update: {},
    create: { name: 'Demo Company', slug: 'demo' },
  });

  const roles = [
    { name: 'Admin', description: 'Full access', permissions: ['*'] },
    {
      name: 'Supervisor',
      description: 'Manages operations and tasks',
      permissions: ['inventory:read', 'inventory:write', 'orders:read', 'orders:write', 'tasks:manage'],
    },
    {
      name: 'Operator',
      description: 'Executes warehouse tasks',
      permissions: ['tasks:execute', 'inventory:read'],
    },
    {
      name: 'Viewer',
      description: 'Read-only access',
      permissions: ['inventory:read', 'orders:read'],
    },
  ];

  for (const role of roles) {
    await prisma.role.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: role.name } },
      update: { description: role.description, permissions: role.permissions },
      create: { tenantId: tenant.id, ...role },
    });
  }

  const warehouse = await prisma.warehouse.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'WH1' } },
    update: {},
    create: { tenantId: tenant.id, code: 'WH1', name: 'Main Warehouse', timezone: 'UTC' },
  });

  const zoneDefs = [
    { code: 'RCV', name: 'Receiving', type: ZoneType.RECEIVING },
    { code: 'STO', name: 'Reserve Storage', type: ZoneType.STORAGE },
    { code: 'PCK', name: 'Pick Area', type: ZoneType.PICKING },
    { code: 'PAK', name: 'Packing', type: ZoneType.PACKING },
    { code: 'SHP', name: 'Shipping', type: ZoneType.SHIPPING },
    { code: 'QUA', name: 'Quarantine', type: ZoneType.QUARANTINE },
  ];

  const zoneIds: Record<string, string> = {};
  for (const z of zoneDefs) {
    const zone = await prisma.zone.upsert({
      where: { warehouseId_code: { warehouseId: warehouse.id, code: z.code } },
      update: {},
      create: { tenantId: tenant.id, warehouseId: warehouse.id, ...z },
    });
    zoneIds[z.code] = zone.id;
  }

  type LocDef = {
    code: string;
    zone: string;
    type: LocationType;
    aisle?: string;
    bay?: string;
    level?: string;
  };
  const locs: LocDef[] = [];

  for (const n of ['01', '02']) {
    locs.push({ code: `RCV-DOCK-${n}`, zone: 'RCV', type: LocationType.RECEIVING_DOCK });
  }
  for (const aisle of ['A', 'B']) {
    for (const bay of ['01', '02', '03']) {
      for (const level of ['1', '2', '3']) {
        locs.push({
          code: `${aisle}-${bay}-${level}`,
          zone: 'STO',
          type: LocationType.RESERVE,
          aisle,
          bay,
          level,
        });
      }
    }
  }
  for (const bay of ['01', '02', '03', '04']) {
    locs.push({
      code: `P-${bay}-1`,
      zone: 'PCK',
      type: LocationType.PICK_FACE,
      aisle: 'P',
      bay,
      level: '1',
    });
  }
  for (const n of ['01', '02']) {
    locs.push({ code: `PACK-${n}`, zone: 'PAK', type: LocationType.PACK_STATION });
  }
  locs.push({ code: 'SHIP-DOCK-01', zone: 'SHP', type: LocationType.SHIPPING_DOCK });
  locs.push({ code: 'QUAR-01', zone: 'QUA', type: LocationType.QUARANTINE });

  for (const l of locs) {
    await prisma.location.upsert({
      where: { warehouseId_code: { warehouseId: warehouse.id, code: l.code } },
      update: {},
      create: {
        tenantId: tenant.id,
        warehouseId: warehouse.id,
        zoneId: zoneIds[l.zone],
        code: l.code,
        type: l.type,
        aisle: l.aisle,
        bay: l.bay,
        level: l.level,
      },
    });
  }

  console.log(`Seeded tenant "${tenant.slug}", ${roles.length} roles, 1 warehouse, ${zoneDefs.length} zones, ${locs.length} locations.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());