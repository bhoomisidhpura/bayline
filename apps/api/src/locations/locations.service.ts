import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LocationType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateLocationInput, UpdateLocationInput } from './location.schema.js';

export type LocationQuery = {
  search?: string;
  zone?: string;
  type?: string;
  page?: string;
  pageSize?: string;
};

const locationSelect = {
  id: true,
  code: true,
  type: true,
  aisle: true,
  bay: true,
  level: true,
  isActive: true,
  zone: { select: { code: true, name: true } },
} satisfies Prisma.LocationSelect;

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  private async findZone(tenantId: string, code: string) {
    // Fine while there is one warehouse. With several, this will also filter by warehouse.
    const zone = await this.prisma.zone.findFirst({ where: { tenantId, code } });
    if (!zone) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: { zoneCode: ['Zone not found'] },
      });
    }
    return zone;
  }

  private handleWriteError(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException({
        message: 'Validation failed',
        errors: { code: ['A location with this code already exists'] },
      });
    }
    throw e;
  }

  async list(tenantId: string, query: LocationQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 15));
    const search = query.search?.trim();
    const validType = Object.values(LocationType).includes(query.type as LocationType);

    const where: Prisma.LocationWhereInput = {
      tenantId,
      ...(search ? { code: { contains: search, mode: 'insensitive' } } : {}),
      ...(query.zone ? { zone: { code: query.zone } } : {}),
      ...(validType ? { type: query.type as LocationType } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.location.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: locationSelect,
      }),
      this.prisma.location.count({ where }),
    ]);

    return { data: rows, total, page, pageSize };
  }

  zones(tenantId: string) {
    return this.prisma.zone.findMany({
      where: { tenantId },
      orderBy: { code: 'asc' },
      select: { code: true, name: true },
    });
  }

  async create(tenantId: string, input: CreateLocationInput) {
    const zone = await this.findZone(tenantId, input.zoneCode);

    try {
      return await this.prisma.location.create({
        data: {
          tenantId,
          warehouseId: zone.warehouseId,
          zoneId: zone.id,
          code: input.code,
          type: input.type,
          aisle: input.aisle,
          bay: input.bay,
          level: input.level,
        },
        select: locationSelect,
      });
    } catch (e) {
      return this.handleWriteError(e);
    }
  }

  async update(tenantId: string, id: string, input: UpdateLocationInput) {
    const existing = await this.prisma.location.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Location not found');

    const zone = input.zoneCode ? await this.findZone(tenantId, input.zoneCode) : undefined;

    try {
      return await this.prisma.location.update({
        where: { id },
        data: {
          code: input.code,
          type: input.type,
          aisle: input.aisle,
          bay: input.bay,
          level: input.level,
          isActive: input.isActive,
          zoneId: zone?.id,
          warehouseId: zone?.warehouseId,
        },
        select: locationSelect,
      });
    } catch (e) {
      return this.handleWriteError(e);
    }
  }
}