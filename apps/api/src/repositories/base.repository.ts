import { container, PgPool, ServiceUnavailableException } from 'streetjs';

export type Row = Record<string, unknown>;

/** Map snake_case DB row to camelCase by convention. */
export function toCamel(row: Row): Row {
  const result: Row = {};
  for (const [key, value] of Object.entries(row)) {
    const camel = key.replace(/_([a-z])/g, (_, c) => (c as string).toUpperCase());
    result[camel] = value;
  }
  return result;
}

/** Resolve the PgPool from DI, throwing a 503 if unavailable. */
export function resolvePool(): PgPool {
  try {
    return container.resolve(PgPool);
  } catch {
    throw new ServiceUnavailableException(
      'Database not configured — set DATABASE_URL in .env'
    );
  }
}
