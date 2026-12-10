import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hash } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { BUILT_IN_ROLES, PERMISSION_CATALOG } from './permissions.js';
import type { CreateUserInput, UpdateUserInput } from './users.schema.js';

export type UserQuery = {
  search?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

function fail(field: string, message: string): never {
  throw new BadRequestException({ message: 'Validation failed', errors: { [field]: [message] } });
}

const isAdminRole = (permissions: string[]) => permissions.includes('*');

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveRoles(tenantId: string, names: string[]) {
    const unique = [...new Set(names)];
    const found = await this.prisma.role.findMany({
      where: { tenantId, name: { in: unique } },
      select: { id: true, name: true, permissions: true },
    });
    if (found.length !== unique.length) {
      const missing = unique.filter((n) => !found.some((f) => f.name === n));
      fail('roles', `Unknown role: ${missing.join(', ')}`);
    }
    return found;
  }

  async list(tenantId: string, query: UserQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 50));
    const search = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      tenantId,
      ...(search
        ? {
            OR: [
              { email: { contains: search, mode: 'insensitive' } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.status === 'active'
        ? { isActive: true }
        : query.status === 'inactive'
          ? { isActive: false }
          : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          isActive: true,
          createdAt: true,
          roles: { select: { role: { select: { name: true, permissions: true } } } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const data = rows.map(({ roles, ...u }) => ({
      ...u,
      roles: roles.map((r) => r.role.name).sort(),
      isAdmin: roles.some((r) => isAdminRole(r.role.permissions)),
    }));
    return { data, total, page, pageSize };
  }

  async roles(tenantId: string) {
    const [roles, counts] = await Promise.all([
      this.prisma.role.findMany({
        where: { tenantId },
        select: { id: true, name: true, description: true, permissions: true },
      }),
      this.prisma.userRole.groupBy({
        by: ['roleId'],
        where: { role: { tenantId } },
        _count: { _all: true },
      }),
    ]);
    const users = new Map(counts.map((c) => [c.roleId, c._count._all]));
    const rank = (name: string) => {
      const i = BUILT_IN_ROLES.indexOf(name);
      return i === -1 ? BUILT_IN_ROLES.length : i;
    };

    return {
      roles: roles
        .map((r) => ({ ...r, userCount: users.get(r.id) ?? 0, builtIn: BUILT_IN_ROLES.includes(r.name) }))
        .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)),
      catalog: PERMISSION_CATALOG,
    };
  }

  async create(tenantId: string, input: CreateUserInput) {
    const chosen = await this.resolveRoles(tenantId, input.roles);
    // Hashing is slow on purpose, so it happens before the transaction starts.
    const passwordHash = await hash(input.password, 10);

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Saves run one at a time per company, so two people cannot both claim one email.
        await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

        const exists = await tx.user.findFirst({
          where: { tenantId, email: input.email },
          select: { id: true },
        });
        if (exists) {
          throw new ConflictException({
            message: 'Validation failed',
            errors: { email: ['A user with this email already exists'] },
          });
        }

        return tx.user.create({
          data: {
            tenantId,
            email: input.email,
            firstName: input.firstName,
            lastName: input.lastName,
            passwordHash,
            roles: { create: chosen.map((r) => ({ roleId: r.id })) },
          },
          select: { id: true, email: true },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({
          message: 'Validation failed',
          errors: { email: ['A user with this email already exists'] },
        });
      }
      throw e;
    }
  }

  async update(tenantId: string, actorId: string, id: string, input: UpdateUserInput) {
    const chosen = await this.resolveRoles(tenantId, input.roles);
    const passwordHash = input.password ? await hash(input.password, 10) : undefined;
    const choosesAdmin = chosen.some((r) => isAdminRole(r.permissions));

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

      const user = await tx.user.findFirst({
        where: { id, tenantId },
        select: { isActive: true, roles: { select: { role: { select: { permissions: true } } } } },
      });
      if (!user) throw new NotFoundException('User not found');

      const wasAdmin = user.roles.some((r) => isAdminRole(r.role.permissions));
      const isSelf = id === actorId;

      if (isSelf && !input.isActive) fail('isActive', 'You cannot switch off your own account');
      if (isSelf && wasAdmin && !choosesAdmin) {
        fail('roles', 'You cannot remove your own Admin access. Ask another Admin.');
      }

      // The company must always keep at least one active Admin.
      if (user.isActive && wasAdmin && !(input.isActive && choosesAdmin)) {
        const others = await tx.user.count({
          where: {
            tenantId,
            isActive: true,
            id: { not: id },
            roles: { some: { role: { permissions: { has: '*' } } } },
          },
        });
        if (others === 0) fail('roles', 'At least one active Admin must remain');
      }

      await tx.user.update({
        where: { id },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          isActive: input.isActive,
          ...(passwordHash ? { passwordHash } : {}),
        },
      });
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({ data: chosen.map((r) => ({ userId: id, roleId: r.id })) });
      return { id };
    });
  }
}
