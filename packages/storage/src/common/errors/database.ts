import { EaraError } from '@eara/core';
import { PG_ERROR } from '../constants/error-codes.ts';

/** Row-level security refused a write. */
export const isRlsRefusal = (error: unknown): boolean => pgCode(error) === PG_ERROR.forbidden;

/** A unique constraint refused the row. */
export const isUniqueViolation = (error: unknown): boolean => pgCode(error) === PG_ERROR.duplicate;

/** Our database functions refuse with one of two codes. This turns them into our own errors. */
export async function refusalsAsErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (pgCode(error) === PG_ERROR.forbidden) throw new EaraError('forbidden', 'Not allowed');
    if (pgCode(error) === PG_ERROR.notFound) throw new EaraError('not_found', 'Not found');
    throw error;
  }
}

/** Throws when a change meant for one row found none, because of a wrong id or workspace. */
export function expectOneRow(
  result: { numUpdatedRows?: bigint; numDeletedRows?: bigint },
  what: string,
): void {
  const count = result.numUpdatedRows ?? result.numDeletedRows ?? 0n;
  if (count !== 1n) throw new Error(`${what}: expected 1 row, got ${count}`);
}

const pgCode = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : undefined;
