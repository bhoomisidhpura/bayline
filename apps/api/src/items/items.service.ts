import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateItemInput, UpdateItemInput } from './item.schema.js';

export type ItemQuery = {
  search?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

const itemSelect = {
  id: true,
  sku: true,
  name: true,
  description: true,
  baseUom: true,
  isLotTracked: true,
  isSerialTracked: true,
  weightKg: true,
  lengthCm: true,
  widthCm: true,
  heightCm: true,
  isActive: true,
  uoms: { select: { code: true, quantity: true }, orderBy: { quantity: 'asc' } },
  barcodes: { select: { barcode: true, uomCode: true }, orderBy: { barcode: 'asc' } },
} satisfies Prisma.ItemSelect;

@Injectable()
export class ItemsService {
  constructor(private readonly prisma: PrismaService) {}

  private fields(input: CreateItemInput) {
    return {
      sku: input.sku,
      name: input.name,
      description: input.description,
      baseUom: input.baseUom,
      isLotTracked: input.isLotTracked,
      isSerialTracked: input.isSerialTracked,
      weightKg: input.weightKg,
      lengthCm: input.lengthCm,
      widthCm: input.widthCm,
      heightCm: input.heightCm,
    };
  }

  private children(tenantId: string, input: CreateItemInput) {
    return {
      uoms: { create: input.uoms.map((u) => ({ code: u.code, quantity: u.quantity })) },
      barcodes: {
        create: input.barcodes.map((b) => ({
          tenantId,
          barcode: b.barcode,
          uomCode: b.uomCode ?? input.baseUom,
        })),
      },
    };
  }

  /** Reports every clash at once, so the form can show them together. */
  private async assertUnique(tenantId: string, input: CreateItemInput, excludeId?: string) {
    const errors: Record<string, string[]> = {};

    const sku = await this.prisma.item.findFirst({
      where: { tenantId, sku: input.sku, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
    if (sku) errors.sku = ['An item with this SKU already exists'];

    if (input.barcodes.length > 0) {
      const taken = await this.prisma.itemBarcode.findMany({
        where: {
          tenantId,
          barcode: { in: input.barcodes.map((b) => b.barcode) },
          ...(excludeId ? { itemId: { not: excludeId } } : {}),
        },
        select: { barcode: true },
      });
      if (taken.length > 0) {
        errors.barcodes = [`Already used by another item: ${taken.map((t) => t.barcode).join(', ')}`];
      }
    }

    if (Object.keys(errors).length > 0) {
      throw new ConflictException({ message: 'Validation failed', errors });
    }
  }

  private handleWriteError(e: unknown): never {
    // Only reached if two people save a clashing item at the same moment.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('Another item with this SKU or barcode was saved at the same time. Please try again.');
    }
    throw e;
  }

  async list(tenantId: string, query: ItemQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 15));
    const search = query.search?.trim();

    const where: Prisma.ItemWhereInput = {
      tenantId,
      ...(search
        ? {
            OR: [
              { sku: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
              { barcodes: { some: { barcode: { contains: search, mode: 'insensitive' } } } },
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
      this.prisma.item.findMany({
        where,
        orderBy: { sku: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: itemSelect,
      }),
      this.prisma.item.count({ where }),
    ]);

    return { data: rows, total, page, pageSize };
  }

  async create(tenantId: string, input: CreateItemInput) {
    await this.assertUnique(tenantId, input);
    try {
      return await this.prisma.item.create({
        data: { tenantId, ...this.fields(input), ...this.children(tenantId, input) },
        select: itemSelect,
      });
    } catch (e) {
      return this.handleWriteError(e);
    }
  }

  async update(tenantId: string, id: string, input: UpdateItemInput) {
    const existing = await this.prisma.item.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Item not found');

    await this.assertUnique(tenantId, input, id);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.itemUom.deleteMany({ where: { itemId: id } });
        await tx.itemBarcode.deleteMany({ where: { itemId: id } });
        return tx.item.update({
          where: { id },
          data: {
            ...this.fields(input),
            isActive: input.isActive,
            ...this.children(tenantId, input),
          },
          select: itemSelect,
        });
      });
    } catch (e) {
      return this.handleWriteError(e);
    }
  }
}