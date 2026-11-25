import { BadRequestException } from '@nestjs/common';
import { LocationType } from '@prisma/client';
import { z } from 'zod';

// Empty text becomes null (cleared); a missing field stays undefined (unchanged).
const optionalText = z
  .string()
  .trim()
  .max(10, 'Maximum 10 characters')
  .optional()
  .transform((v) => (v === '' ? null : v));

export const createLocationSchema = z.object({
  code: z
    .string({ required_error: 'Code is required' })
    .trim()
    .toUpperCase()
    .min(1, 'Code is required')
    .max(30, 'Maximum 30 characters')
    .regex(/^[A-Z0-9][A-Z0-9-]*$/, 'Use letters, numbers and dashes only'),
  zoneCode: z.string({ required_error: 'Choose a zone' }).trim().min(1, 'Choose a zone'),
  type: z.nativeEnum(LocationType, {
    errorMap: () => ({ message: 'Choose a location type' }),
  }),
  aisle: optionalText,
  bay: optionalText,
  level: optionalText,
});

export const updateLocationSchema = createLocationSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });

export type CreateLocationInput = z.output<typeof createLocationSchema>;
export type UpdateLocationInput = z.output<typeof updateLocationSchema>;

export function parseOrThrow<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new BadRequestException({
      message: 'Validation failed',
      errors: result.error.flatten().fieldErrors,
    });
  }
  return result.data;
}