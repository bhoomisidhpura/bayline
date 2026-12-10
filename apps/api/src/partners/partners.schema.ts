import { NotFoundException } from '@nestjs/common';
import { z } from 'zod';

export const PARTNER_KINDS = ['suppliers', 'customers', 'carriers'] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];

export function parseKind(value: string): PartnerKind {
  if ((PARTNER_KINDS as readonly string[]).includes(value)) return value as PartnerKind;
  throw new NotFoundException('Unknown partner type');
}

const name = z
  .string({ required_error: 'Name is required' })
  .trim()
  .min(1, 'Name is required')
  .max(80, 'Maximum 80 characters');

export const createPartnerSchema = z.object({
  code: z
    .string({ required_error: 'Code is required' })
    .trim()
    .toUpperCase()
    .min(1, 'Code is required')
    .max(20, 'Maximum 20 characters')
    .regex(/^[A-Z0-9][A-Z0-9_-]*$/, 'Use letters, numbers, dashes and underscores only'),
  name,
});

export const updatePartnerSchema = z.object({
  name,
  isActive: z.boolean({ required_error: 'Choose a status' }),
});

export type CreatePartnerInput = z.output<typeof createPartnerSchema>;
export type UpdatePartnerInput = z.output<typeof updatePartnerSchema>;
