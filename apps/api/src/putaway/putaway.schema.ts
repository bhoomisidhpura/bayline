import { z } from 'zod';

export const completeSchema = z.object({
  locationCode: z
    .string({ required_error: 'Choose a location' })
    .trim()
    .toUpperCase()
    .min(1, 'Choose a location'),
  quantity: z
    .number({
      required_error: 'Quantity is required',
      invalid_type_error: 'Quantity must be a whole number',
    })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(1_000_000, 'Too large'),
});

export type CompleteInput = z.output<typeof completeSchema>;
