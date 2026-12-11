import { createInterface } from 'node:readline/promises';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Everything that records what happened. Items, locations, partners, users and reason codes stay.
const TABLES = [
  'allocations',
  'carton_lines',
  'cartons',
  'tasks',
  'sales_order_lines',
  'sales_orders',
  'shipments',
  'purchase_order_lines',
  'purchase_orders',
  'cycle_count_lines',
  'cycle_count_locations',
  'cycle_counts',
  'inventory_movements',
  'inventory_balances',
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset a production database.');
  }

  const tenants = await prisma.tenant.findMany({ select: { slug: true } });
  if (tenants.length !== 1 || tenants[0].slug !== 'demo') {
    throw new Error('Refusing to reset: this command only runs on a database that holds just the demo company.');
  }

  if (process.env.DEMO_RESET_YES !== '1') {
    if (!process.stdin.isTTY) {
      throw new Error('No terminal to ask for confirmation. Run it as: DEMO_RESET_YES=1 pnpm demo:reset');
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(
      '\nThis deletes ALL orders, tasks, shipments, purchase orders and stock for the demo company.\nType RESET to continue: ',
    );
    rl.close();
    if (answer.trim() !== 'RESET') {
      console.log('Cancelled. Nothing was changed.');
      process.exitCode = 1;
      return;
    }
  }

  // TRUNCATE does not trigger the ledger's "append-only" protection, which only guards row edits.
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  // Leftovers from the test suite (every test record is named ZZ... or zzt....).
  await prisma.user.deleteMany({ where: { email: { startsWith: 'zzt.' } } });
  await prisma.supplier.deleteMany({ where: { code: { startsWith: 'ZZ' } } });
  await prisma.customer.deleteMany({ where: { code: { startsWith: 'ZZ' } } });
  await prisma.carrier.deleteMany({ where: { code: { startsWith: 'ZZ' } } });
  await prisma.reasonCode.deleteMany({ where: { code: { startsWith: 'ZZ' } } });

  console.log('Cleared all transactional data.');
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
