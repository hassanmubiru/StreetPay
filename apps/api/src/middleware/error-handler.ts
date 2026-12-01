import type { StreetContext } from 'streetjs';
import { BadRequestException } from 'streetjs';
import { ZodError } from 'zod';

/**
 * Handle Zod validation errors uniformly.
 * Rethrows non-Zod errors so StreetJS global error handler catches them.
 */
export function handleZodError(ctx: StreetContext, err: unknown): void {
  if (err instanceof ZodError) {
    ctx.json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
    }, 400);
    return;
  }
  throw err; // let StreetJS handle it
}
