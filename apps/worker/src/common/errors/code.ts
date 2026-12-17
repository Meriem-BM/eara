import { isEaraError } from '@eara/core';

/** What a log may say about an error: its code or name. The message may hold content. */
export function errorCode(error: unknown): string {
  if (isEaraError(error)) return error.code;
  return error instanceof Error ? error.name : 'unknown';
}
