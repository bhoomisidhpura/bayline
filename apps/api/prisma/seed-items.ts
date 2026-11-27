import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type Demo = {
  sku: string;
  name: string;
  pack?: [string, number];
  lot?: boolean;
  serial?: boolean;
  weightKg: number;
};

const items: Demo[] = [
  { sku: 'WIDGET-001', name: 'Steel Widget, small', pack: ['CASE', 12], weightKg: 0.25 },
  { sku: 'WIDGET-002', name: 'Steel Widget, large', pack: ['CASE', 6], weightKg: 0.6 },
  { sku: 'BOLT-M8-50', name: 'Hex Bolt M8 x 50 mm', pack: ['BOX', 100], weightKg: 0.04 },
  { sku: 'CABLE-USBC-1M', name: 'USB-C Cable 1 m', pack: ['CASE', 20], weightKg: 0.08 },
  { sku: 'TSHIRT-BLK-M', name: 'T-Shirt, black, M', pack: ['CASE', 24], weightKg: 0.2 },
  { sku: 'MUG-WHT', name: 'Ceramic Mug, white', pack: ['CASE', 12], weightKg: 0.35 },
  { sku: 'COFFEE-1KG', name: 'Coffee Beans 1 kg', pack: ['CASE', 10], lot: true, weightKg: 1.05 },
  { sku: 'PROTEIN-2LB', name: 'Protein Powder 2 lb', pack: ['CASE', 6], lot: true, weightKg: 1.0 },
  { sku: 'VITAMIN-C-100', name: 'Vitamin C, 100 tablets', pack: ['CASE', 24], lot: true, weightKg: 0.15 },
  { sku: 'LAPTOP-15', name: 'Laptop 15 inch', serial: true, weightKg: 1.8 },
  { sku: 'PHONE-X', name: 'Smartphone X', serial: true, weightKg: 0.19 },
  { sku: 'LABEL-4X6', name: 'Thermal Label 4x6, roll', pack: ['CASE', 12], weightKg: 0.4 },
];

async function main() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } });

  for (const [i, d] of items.entries()) {
    const base = `9900${String(i + 1).padStart(4, '0')}`; // demo barcodes, e.g. 990000010001
    await prisma.item.upsert({
      where: { tenantId_sku: { tenantId: tenant.id, sku: d.sku } },
      update: {},
      create: {
        tenantId: tenant.id,
        sku: d.sku,
        name: d.name,
        baseUom: 'EA',
        isLotTracked: d.lot ?? false,
        isSerialTracked: d.serial ?? false,
        weightKg: d.weightKg,
        uoms: d.pack ? { create: [{ code: d.pack[0], quantity: d.pack[1] }] } : undefined,
        barcodes: {
          create: [
            { tenantId: tenant.id, barcode: `${base}0001`, uomCode: 'EA' },
            ...(d.pack
              ? [{ tenantId: tenant.id, barcode: `${base}0002`, uomCode: d.pack[0] }]
              : []),
          ],
        },
      },
    });
  }

  console.log(`Seeded ${items.length} demo items.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());