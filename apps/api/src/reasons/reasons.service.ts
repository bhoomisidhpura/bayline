import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateReasonInput, UpdateReasonInput } from './reasons.schema.js';

// The screens and checks rely on these, so they can be renamed but never switched off.
const SYSTEM_CODES = new Set([
  'INITIAL_LOAD',
  'COUNT_CORRECTION',
  'FOUND',
  'LOST',
  'DAMAGED',
  'EXPIRED',
  'QUALITY_HOLD',
  'RELEASE_HOLD',
]);

const select = { id: true, code: true, description: true, isActive: true } satisfies Prisma.ReasonCodeSelect;

@Injectable()
export class ReasonsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string) {
    const [rows, used] = await Promise.all([
      this.prisma.reasonCode.findMany({ where: { tenantId }, orderBy: { code: 'asc' }, select }),
      this.prisma.inventoryMovement.groupBy({
        by: ['reasonCode'],
        where: { tenantId, reasonCode: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const uses = new Map(used.map((u) => [u.reasonCode, u._count._all] as [string | null, number]));
    return {
      data: rows.map((r) => ({ ...r, system: SYSTEM_CODES.has(r.code), uses: uses.get(r.code) ?? 0 })),
    };
  }

  async create(tenantId: string, input: CreateReasonInput) {
    try {
      return await this.prisma.reasonCode.create({
        data: { tenantId, code: input.code, description: input.description },
        select,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({
          message: 'Validation failed',
          errors: { code: ['This code is already used'] },
        });
      }
      throw e;
    }
  }

  async update(tenantId: string, id: string, input: UpdateReasonInput) {
    const existing = await this.prisma.reasonCode.findFirst({
      where: { id, tenantId },
      select: { code: true },
    });
    if (!existing) throw new NotFoundException('Reason code not found');
    if (SYSTEM_CODES.has(existing.code) && !input.isActive) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: { isActive: ['Built-in reason codes cannot be switched off'] },
      });
    }
    return this.prisma.reasonCode.update({
      where: { id },
      data: { description: input.description, isActive: input.isActive },
      select,
    });
  }
}
