import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@prisma/client';
import { compare, hashSync } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth.types.js';
import type { LoginInput } from './auth.schema.js';

const userInclude = { roles: { include: { role: true } } } satisfies Prisma.UserInclude;
type UserWithRoles = Prisma.UserGetPayload<{ include: typeof userInclude }>;

// Compared against when the email is unknown, so response time
// does not reveal which emails exist.
const DUMMY_HASH = hashSync('not-a-real-password', 10);

function toAuthUser(user: UserWithRoles): AuthUser {
  const roles = user.roles.map((ur) => ur.role);
  return {
    id: user.id,
    tenantId: user.tenantId,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roles: roles.map((r) => r.name),
    permissions: [...new Set(roles.flatMap((r) => r.permissions))],
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(input: LoginInput) {
    const company = input.company ?? process.env.DEFAULT_TENANT_SLUG ?? 'demo';

    const user = await this.prisma.user.findFirst({
      where: { email: input.email, isActive: true, tenant: { slug: company, isActive: true } },
      include: userInclude,
    });

    const valid = await compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) throw new UnauthorizedException('Invalid email or password');

    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return { accessToken, user: toAuthUser(user) };
  }

  /** Loads the current user fresh from the database; null if missing or deactivated. */
  async loadUser(id: string): Promise<AuthUser | null> {
    const user = await this.prisma.user.findFirst({
      where: { id, isActive: true, tenant: { isActive: true } },
      include: userInclude,
    });
    return user ? toAuthUser(user) : null;
  }
}