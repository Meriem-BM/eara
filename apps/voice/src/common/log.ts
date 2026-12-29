import type { LogFields } from '@eara/config';

// Ids, kinds and timings only: never what anyone said.

export type MeetingEvent =
  | 'page connected'
  | 'floor open'
  | 'floor close'
  | 'stopped speaking'
  | 'address checked'
  | 'address check failed'
  | 'model call failed'
  | 'room lookup failed'
  | 'memory off'
  | 'recall connection lost'
  | 'chat post failed'
  | 'no meeting time left'
  | 'meeting time check failed';

export type MeetingLog = (event: MeetingEvent, fields?: LogFields) => void;

/** The error's name and code: its message may hold what was said. */
export function errorKind(error: unknown): Record<string, string> {
  if (!(error instanceof Error)) return { error: typeof error };
  const code = 'code' in error && typeof error.code === 'string' ? { code: error.code } : {};
  return { error: error.name, ...code };
}
