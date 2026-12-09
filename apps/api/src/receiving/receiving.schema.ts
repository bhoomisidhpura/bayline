import { z } from 'zod';

export const receiveSchema = z.object({
  locationCode: z
    .string({ required_error: 'Choose a receiving dock' })
    .trim()
    .toUpperCase()
    .min(1, 'Choose a receiving dock'),
  lines: z
    .array(
      z.object({
        lineId: z.string().uuid('Invalid line'),
        quantity: z
          .number({ invalid_type_error: 'Quantity must be a whole number' })
          .int('Quantity must be a whole number')
          .min(1, 'Quantity must be at least 1')
          .max(1_000_000, 'Too large'),
        lot: z
          .string()
          .trim()
          .toUpperCase()
          .max(30, 'Maximum 30 characters')
          .regex(/^[A-Z0-9._-]*$/, 'Lot: letters, numbers, dots, dashes and underscores only')
          .default(''),
      }),
    )
    .min(1, 'Enter a quantity for at least one line')
    .max(100, 'Too many lines'),
});

export type ReceiveInput = z.output<typeof receiveSchema>;
