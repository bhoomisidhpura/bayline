import { z } from 'zod';

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Enter a valid email'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(200),
  // Optional: which company to sign in to. Defaults to DEFAULT_TENANT_SLUG.
  company: z.string().trim().toLowerCase().min(1).max(50).optional(),
});

export type LoginInput = z.output<typeof loginSchema>;