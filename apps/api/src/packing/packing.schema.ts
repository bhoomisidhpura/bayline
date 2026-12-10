import { z } from 'zod';

export const closeCartonSchema = z
  .object({
    weightKg: z
      .number({
        required_error: 'Enter the carton weight',
        invalid_type_error: 'Weight must be a number',
      })
      .positive('Weight must be more than 0')
      .max(1000, 'Too heavy'),
    lines: z
      .array(
        z.object({
          lineId: z.string().uuid('Invalid line'),
          quantity: z
            .number({ invalid_type_error: 'Quantity must be a whole number' })
            .int('Quantity must be a whole number')
            .min(1, 'Quantity must be at least 1')
            .max(1_000_000, 'Too large'),
        }),
      )
      .min(1, 'Scan at least one item')
      .max(100, 'Too many lines'),
  })
  .superRefine((d, ctx) => {
    const seen = new Set<string>();
    for (const l of d.lines) {
      if (seen.has(l.lineId)) {
        ctx.addIssue({ code: 'custom', path: ['lines'], message: 'A line is listed twice' });
      }
      seen.add(l.lineId);
    }
  });

export type CloseCartonInput = z.output<typeof closeCartonSchema>;
