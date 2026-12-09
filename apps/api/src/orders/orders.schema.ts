import { z } from 'zod';

export const createOrderSchema = z
  .object({
    customerCode: z
      .string({ required_error: 'Choose a customer' })
      .trim()
      .toUpperCase()
      .min(1, 'Choose a customer'),
    dueDate: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null))
      .refine(
        (v) => v === null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))),
        'Use a valid date',
      ),
    lines: z
      .array(
        z.object({
          sku: z
            .string({ required_error: 'SKU is required' })
            .trim()
            .toUpperCase()
            .min(1, 'SKU is required'),
          quantity: z
            .number({
              required_error: 'Quantity is required',
              invalid_type_error: 'Quantity must be a whole number',
            })
            .int('Quantity must be a whole number')
            .min(1, 'Quantity must be at least 1')
            .max(100_000, 'Too large'),
        }),
      )
      .min(1, 'Add at least one line')
      .max(50, 'At most 50 lines'),
  })
  .superRefine((d, ctx) => {
    const seen = new Set<string>();
    for (const l of d.lines) {
      if (seen.has(l.sku)) {
        ctx.addIssue({ code: 'custom', path: ['lines'], message: `SKU ${l.sku} is listed twice` });
      }
      seen.add(l.sku);
    }
  });

export type CreateOrderInput = z.output<typeof createOrderSchema>;
