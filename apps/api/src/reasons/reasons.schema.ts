import { z } from 'zod';

const description = z
  .string({ required_error: 'Description is required' })
  .trim()
  .min(1, 'Description is required')
  .max(80, 'Maximum 80 characters');

export const createReasonSchema = z.object({
  code: z
    .string({ required_error: 'Code is required' })
    .trim()
    .toUpperCase()
    .min(1, 'Code is required')
    .max(30, 'Maximum 30 characters')
    .regex(/^[A-Z][A-Z0-9_]*$/, 'Use capital letters, numbers and underscores, starting with a letter'),
  description,
});

export const updateReasonSchema = z.object({
  description,
  isActive: z.boolean({ required_error: 'Choose a status' }),
});

export type CreateReasonInput = z.output<typeof createReasonSchema>;
export type UpdateReasonInput = z.output<typeof updateReasonSchema>;
