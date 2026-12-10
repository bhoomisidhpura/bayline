import { InventoryStatus } from '@prisma/client';
import { z } from 'zod';

const note = z
  .string()
  .trim()
  .max(200, 'Maximum 200 characters')
  .optional()
  .transform((v) => (v ? v : null));

export const createCountSchema = z
  .object({
    zoneCode: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => v || undefined),
    locationCodes: z
      .array(z.string().trim().toUpperCase().min(1))
      .max(50, 'At most 50 locations')
      .optional(),
    note,
  })
  .superRefine((d, ctx) => {
    const hasZone = !!d.zoneCode;
    const hasLocations = (d.locationCodes?.length ?? 0) > 0;
    if (!hasZone && !hasLocations) {
      ctx.addIssue({ code: 'custom', path: ['zoneCode'], message: 'Choose a zone or enter location codes' });
    }
    if (hasZone && hasLocations) {
      ctx.addIssue({ code: 'custom', path: ['zoneCode'], message: 'Use a zone or location codes, not both' });
    }
  });

export const saveLinesSchema = z.object({
  lines: z
    .array(
      z.object({
        lineId: z.string().uuid('Invalid line'),
        quantity: z
          .number({ invalid_type_error: 'Enter a whole number' })
          .int('Enter a whole number')
          .min(0, 'Cannot be negative')
          .max(1_000_000, 'Too large')
          .nullable(),
      }),
    )
    .min(1, 'Nothing to save')
    .max(500, 'Too many lines'),
});

export const extraLineSchema = z.object({
  sku: z
    .string({ required_error: 'SKU is required' })
    .trim()
    .toUpperCase()
    .min(1, 'SKU is required'),
  locationCode: z
    .string({ required_error: 'Location is required' })
    .trim()
    .toUpperCase()
    .min(1, 'Location is required'),
  lot: z
    .string()
    .trim()
    .toUpperCase()
    .max(30, 'Maximum 30 characters')
    .regex(/^[A-Z0-9._-]*$/, 'Lot: letters, numbers, dots, dashes and underscores only')
    .default(''),
  status: z
    .nativeEnum(InventoryStatus, { errorMap: () => ({ message: 'Choose a status' }) })
    .default(InventoryStatus.AVAILABLE),
  quantity: z
    .number({
      required_error: 'Quantity is required',
      invalid_type_error: 'Quantity must be a whole number',
    })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(1_000_000, 'Too large'),
});

export const approveSchema = z.object({
  reasonCode: z
    .string({ required_error: 'Choose a reason' })
    .trim()
    .toUpperCase()
    .min(1, 'Choose a reason'),
  note,
});

export type CreateCountInput = z.output<typeof createCountSchema>;
export type SaveLinesInput = z.output<typeof saveLinesSchema>;
export type ExtraLineInput = z.output<typeof extraLineSchema>;
export type ApproveInput = z.output<typeof approveSchema>;
