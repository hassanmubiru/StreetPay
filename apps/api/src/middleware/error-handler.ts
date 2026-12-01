import type { StreetContext } from 'streetjs';

interface ZodIssue {
  path: Array<string | number>;
  message: string;
}

interface ZodLikeError {
  errors: ZodIssue[];
}

function isZodError(err: unknown): err is ZodLikeError {
  return (
    typeof err === 'object' && err !== null &&
    'errors' in err && Array.isArray((err as ZodLikeError).errors)
  );
}

/**
 * Handle Zod validation errors uniformly.
 * Rethrows non-Zod errors so StreetJS global error handler catches them.
 */
export function handleZodError(ctx: StreetContext, err: unknown): void {
  if (isZodError(err)) {
    ctx.json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: (err as ZodLikeError).errors.map((e: ZodIssue) => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
    }, 400);
    return;
  }
  throw err; // let StreetJS handle it
}
