// Ids, kinds and timings only: never what anyone said.

export type VoiceEvent =
  | 'floor open'
  | 'floor close'
  | 'stopped speaking'
  | 'address checked'
  | 'address check failed'
  | 'background work ended'
  | 'background work failed';

export type VoiceLog = (
  event: VoiceEvent,
  fields?: Record<string, string | number | boolean>,
) => void;

/** The error's name and code: its message may hold what was said. */
export function errorKind(error: unknown): Record<string, string> {
  if (!(error instanceof Error)) return { error: typeof error };
  const code = 'code' in error && typeof error.code === 'string' ? { code: error.code } : {};
  return { error: error.name, ...code };
}
