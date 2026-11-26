import { BadRequestException } from '@nestjs/common';
import type { z } from 'zod';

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