import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

const rolePermissions: Record<string, string[]> = {
  Admin: ['*'],
  Supervisor: [
    'inventory:read',
    'inventory:write',
    'orders:read',
    'orders:write',
    'tasks:manage',
    'tasks:execute',
    'locations:read',
    'items:read',
    'items:write',
    'receiving:read',
    'receiving:receive',
    'partners:read',
    'partners:write',
  ],
  Operator: [
    'tasks:execute',
    'inventory:read',
    'locations:read',
    'items:read',
    'receiving:read',
    'receiving:receive',
    'partners:read',
  ],
  Viewer: [
    'inventory:read',
    'orders:read',
    'locations:read',
    'items:read',
    'receiving:read',
    'partners:read',
  ],
};

const users = [
  { email: 'admin@demo.test', firstName: 'Demo', lastName: 'Admin', role: 'Admin' },
  { email: 'viewer@demo.test', firstName: 'Demo', lastName: 'Viewer', role: 'Viewer' },
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo users in production.');
  }
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) {
    throw new Error('SEED_ADMIN_PASSWORD is not set. Add it to your .env file.');
  }

  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'demo' } });
  const passwordHash = await hash(password, 10);

  for (const [name, permissions] of Object.entries(rolePermissions)) {
    await prisma.role.update({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      data: { permissions },
    });
  }

  for (const u of users) {
    const user = await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: u.email } },
      update: { passwordHash, firstName: u.firstName, lastName: u.lastName, isActive: true },
      create: {
        tenantId: tenant.id,
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
      },
    });
    const role = await prisma.role.findUniqueOrThrow({
      where: { tenantId_name: { tenantId: tenant.id, name: u.role } },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });
  }

  console.log(`Seeded permissions for ${Object.keys(rolePermissions).length} roles and ${users.length} users.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
