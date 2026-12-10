import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreatePartnerInput, PartnerKind, UpdatePartnerInput } from './partners.schema.js';

export type PartnerQuery = {
  search?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

type Row = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdAt: Date;
  uses: number;
};
type Saved = { id: string; code: string; name: string; isActive: boolean };

// A fixed list, so the table names that go into the SQL can never come from a request.
const TABLES: Record<PartnerKind, { table: string; usage: string; fk: string }> = {
  suppliers: { table: 'suppliers', usage: 'purchase_orders', fk: 'supplier_id' },
  customers: { table: 'customers', usage: 'sales_orders', fk: 'customer_id' },
  carriers: { table: 'carriers', usage: 'shipments', fk: 'carrier_id' },
};

@Injectable()
export class PartnersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, kind: PartnerKind, query: PartnerQuery) {
    const t = TABLES[kind];
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(query.pageSize) || 100));
    const search = query.search?.trim();
    // Typed % and _ are matched literally, not as wildcards.
    const like = search ? `%${search.replace(/[\\%_]/g, '\\$&')}%` : null;

    const filters = Prisma.sql`t.tenant_id = ${tenantId}::uuid
      ${like ? Prisma.sql`AND (t.code ILIKE ${like} OR t.name ILIKE ${like})` : Prisma.empty}
      ${
        query.status === 'active'
          ? Prisma.sql`AND t.is_active`
          : query.status === 'inactive'
            ? Prisma.sql`AND NOT t.is_active`
            : Prisma.empty
      }`;

    const [data, counted] = await Promise.all([
      this.prisma.$queryRaw<Row[]>(Prisma.sql`
        SELECT t.id, t.code, t.name, t.is_active AS "isActive", t.created_at AS "createdAt",
               (SELECT COUNT(*) FROM ${Prisma.raw(t.usage)} u WHERE u.${Prisma.raw(t.fk)} = t.id)::int AS uses
        FROM ${Prisma.raw(t.table)} t
        WHERE ${filters}
        ORDER BY t.name ASC
        LIMIT ${pageSize}::int OFFSET ${(page - 1) * pageSize}::int`),
      this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
        SELECT COUNT(*)::int AS n FROM ${Prisma.raw(t.table)} t WHERE ${filters}`),
    ]);

    return { data, total: counted[0]?.n ?? 0, page, pageSize };
  }

  async create(tenantId: string, kind: PartnerKind, input: CreatePartnerInput) {
    const table = Prisma.raw(TABLES[kind].table);
    return this.prisma.$transaction(async (tx) => {
      // Saves run one at a time per company, so two people cannot both claim the same code.
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

      const taken = await tx.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT id FROM ${table} WHERE tenant_id = ${tenantId}::uuid AND code = ${input.code}`,
      );
      if (taken.length > 0) {
        throw new ConflictException({
          message: 'Validation failed',
          errors: { code: ['This code is already used'] },
        });
      }

      const rows = await tx.$queryRaw<Saved[]>(Prisma.sql`
        INSERT INTO ${table} (id, tenant_id, code, name, is_active, created_at)
        VALUES (gen_random_uuid(), ${tenantId}::uuid, ${input.code}, ${input.name}, true, now())
        RETURNING id, code, name, is_active AS "isActive"`);
      return rows[0];
    });
  }

  async update(tenantId: string, kind: PartnerKind, id: string, input: UpdatePartnerInput) {
    const table = Prisma.raw(TABLES[kind].table);
    const rows = await this.prisma.$queryRaw<Saved[]>(Prisma.sql`
      UPDATE ${table}
      SET name = ${input.name}, is_active = ${input.isActive}
      WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
      RETURNING id, code, name, is_active AS "isActive"`);
    if (rows.length === 0) throw new NotFoundException('Not found');
    return rows[0];
  }
}
