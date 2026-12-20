import { EaraError } from '@eara/core';

const pgCode = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : undefined;

/** Postgres refused a write under row-level security ("new row violates row-level security policy"). */
export const isRlsRefusal = (error: unknown): boolean => pgCode(error) === '42501';

/** A unique constraint refused the row. */
export const isUniqueViolation = (error: unknown): boolean => pgCode(error) === '23505';

/**
 * A definer function's refusals as typed errors: insufficient_privilege is
 * `forbidden`, no_data_found is `not_found`. Anything else is unexpected and rethrown.
 */
export async function refusalsAsErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (pgCode(error) === '42501') throw new EaraError('forbidden', 'Not allowed');
    if (pgCode(error) === 'P0002') throw new EaraError('not_found', 'Not found');
    throw error;
  }
}
