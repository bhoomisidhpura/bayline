import { z } from 'zod';

const firstName = z
  .string({ required_error: 'First name is required' })
  .trim()
  .min(1, 'First name is required')
  .max(50, 'Maximum 50 characters');

const lastName = z
  .string({ required_error: 'Last name is required' })
  .trim()
  .min(1, 'Last name is required')
  .max(50, 'Maximum 50 characters');

// bcrypt only uses the first 72 bytes of a password, so longer ones are refused.
const password = z
  .string({ required_error: 'Password is required' })
  .min(10, 'Use at least 10 characters')
  .max(72, 'Use at most 72 characters');

const roles = z
  .array(z.string().trim().min(1))
  .min(1, 'Choose at least one role')
  .max(10, 'Too many roles');

export const createUserSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Enter a valid email')
    .max(120, 'Maximum 120 characters'),
  firstName,
  lastName,
  password,
  roles,
});

export const updateUserSchema = z.object({
  firstName,
  lastName,
  roles,
  isActive: z.boolean({ required_error: 'Choose a status' }),
  // Empty means "leave the password alone".
  password: z.preprocess((v) => (v === '' ? undefined : v), password.optional()),
});

export type CreateUserInput = z.output<typeof createUserSchema>;
export type UpdateUserInput = z.output<typeof updateUserSchema>;
