import { z } from 'zod';

const uomCode = z
  .string({ required_error: 'Unit is required' })
  .trim()
  .toUpperCase()
  .min(1, 'Unit is required')
  .max(10, 'Maximum 10 characters')
  .regex(/^[A-Z0-9]+$/, 'Unit: letters and numbers only');

const optionalText = z
  .string()
  .trim()
  .max(500, 'Maximum 500 characters')
  .optional()
  .transform((v) => (v === '' ? null : v));

// Empty text clears the value (null); a missing field stays undefined.
const optionalDecimal = z.preprocess(
  (v) => (v === '' ? null : typeof v === 'string' ? Number(v) : v),
  z
    .number({ invalid_type_error: 'Enter a number' })
    .min(0, 'Must be 0 or more')
    .max(9999999, 'Too large')
    .nullable()
    .optional(),
);

const itemBase = z.object({
  sku: z
    .string({ required_error: 'SKU is required' })
    .trim()
    .toUpperCase()
    .min(1, 'SKU is required')
    .max(40, 'Maximum 40 characters')
    .regex(/^[A-Z0-9][A-Z0-9._-]*$/, 'Use letters, numbers, dots, dashes and underscores only'),
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(1, 'Name is required')
    .max(120, 'Maximum 120 characters'),
  description: optionalText,
  baseUom: uomCode.default('EA'),
  isLotTracked: z.boolean().default(false),
  isSerialTracked: z.boolean().default(false),
  weightKg: optionalDecimal,
  lengthCm: optionalDecimal,
  widthCm: optionalDecimal,
  heightCm: optionalDecimal,
  uoms: z
    .array(
      z.object({
        code: uomCode,
        quantity: z
          .number({ invalid_type_error: 'Quantity must be a whole number' })
          .int('Quantity must be a whole number')
          .min(2, 'Quantity must be at least 2')
          .max(1000000, 'Too large'),
      }),
    )
    .max(10, 'At most 10 pack sizes')
    .default([]),
  barcodes: z
    .array(
      z.object({
        barcode: z
          .string({ required_error: 'Barcode is required' })
          .trim()
          .toUpperCase()
          .min(4, 'Barcode must be 4 to 48 characters')
          .max(48, 'Barcode must be 4 to 48 characters')
          .regex(/^[A-Z0-9-]+$/, 'Barcode: letters, numbers and dashes only'),
        uomCode: uomCode.optional(),
      }),
    )
    .max(20, 'At most 20 barcodes')
    .default([]),
});

function checkItem(d: z.output<typeof itemBase>, ctx: z.RefinementCtx) {
  const units = new Set<string>([d.baseUom]);
  for (const u of d.uoms) {
    if (units.has(u.code)) {
      ctx.addIssue({
        code: 'custom',
        path: ['uoms'],
        message: `Unit ${u.code} is listed twice or matches the base unit`,
      });
    }
    units.add(u.code);
  }

  const seen = new Set<string>();
  for (const b of d.barcodes) {
    if (seen.has(b.barcode)) {
      ctx.addIssue({
        code: 'custom',
        path: ['barcodes'],
        message: `Barcode ${b.barcode} is listed twice`,
      });
    }
    seen.add(b.barcode);
    const unit = b.uomCode ?? d.baseUom;
    if (!units.has(unit)) {
      ctx.addIssue({
        code: 'custom',
        path: ['barcodes'],
        message: `Barcode ${b.barcode} uses unit ${unit}, which this item does not have`,
      });
    }
  }
}

export const createItemSchema = itemBase.superRefine(checkItem);
export const updateItemSchema = itemBase
  .extend({ isActive: z.boolean().default(true) })
  .superRefine(checkItem);

export type CreateItemInput = z.output<typeof createItemSchema>;
export type UpdateItemInput = z.output<typeof updateItemSchema>;