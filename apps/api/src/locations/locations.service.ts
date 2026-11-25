import { Injectable } from '@nestjs/common';
import { LocationType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

export type LocationQuery = {
  search?: string;
  zone?: string;
  type?: string;
  page?: string;
  pageSize?: string;
};

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  // Temporary until auth: every request uses the demo tenant.
  private async tenantId() {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { slug: process.env.DEFAULT_TENANT_SLUG ?? 'demo' },
      select: { id: true },
    });
    return tenant.id;
  }

  async list(query: LocationQuery) {
    const tenantId = await this.tenantId();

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
        select: {
          id: true,
          code: true,
          type: true,
          aisle: true,
          bay: true,
          level: true,
          isActive: true,
          zone: { select: { code: true, name: true } },
        },
      }),
      this.prisma.location.count({ where }),
    ]);

    return { data: rows, total, page, pageSize };
  }

  async zones() {
    const tenantId = await this.tenantId();
    return this.prisma.zone.findMany({
      where: { tenantId },
      orderBy: { code: 'asc' },
      select: { code: true, name: true },
    });
  }
}