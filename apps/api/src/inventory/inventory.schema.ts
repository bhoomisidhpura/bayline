import { InventoryStatus } from '@prisma/client';
import { z } from 'zod';

const sku = z
  .string({ required_error: 'SKU is required' })
  .trim()
  .toUpperCase()
  .min(1, 'SKU is required');

const code = (label: string) =>
  z
    .string({ required_error: `${label} is required` })
    .trim()
    .toUpperCase()
    .min(1, `${label} is required`);

const lot = z
  .string()
  .trim()
  .toUpperCase()
  .max(30, 'Maximum 30 characters')
  .regex(/^[A-Z0-9._-]*$/, 'Lot: letters, numbers, dots, dashes and underscores only')
  .default('');

const status = z.nativeEnum(InventoryStatus, {
  errorMap: () => ({ message: 'Choose a status' }),
});

const quantity = z
  .number({
    required_error: 'Quantity is required',
    invalid_type_error: 'Quantity must be a whole number',
  })
  .int('Quantity must be a whole number')
  .min(1, 'Quantity must be at least 1')
  .max(1_000_000, 'Too large');

const note = z
  .string()
  .trim()
  .max(200, 'Maximum 200 characters')
  .optional()
  .transform((v) => (v ? v : null));

export const adjustSchema = z.object({
  sku,
  locationCode: code('Location'),
  lot,
  status: status.default(InventoryStatus.AVAILABLE),
  direction: z.enum(['increase', 'decrease'], {
    errorMap: () => ({ message: 'Choose increase or decrease' }),
  }),
  quantity,
  reasonCode: code('Reason'),
  note,
});

export const moveSchema = z
  .object({
    sku,
    fromLocationCode: code('From location'),
    toLocationCode: code('To location'),
    lot,
    status: status.default(InventoryStatus.AVAILABLE),
    quantity,
    note,
  })
  .refine((d) => d.fromLocationCode !== d.toLocationCode, {
    path: ['toLocationCode'],
    message: 'Choose a different location',
  });

export const statusSchema = z
  .object({
    sku,
    locationCode: code('Location'),
    lot,
    fromStatus: status,
    toStatus: status,
    quantity,
    reasonCode: code('Reason'),
    note,
  })
  .refine((d) => d.fromStatus !== d.toStatus, {
    path: ['toStatus'],
    message: 'Choose a different status',
  });

export type AdjustInput = z.output<typeof adjustSchema>;
export type MoveInput = z.output<typeof moveSchema>;
export type StatusInput = z.output<typeof statusSchema>;
