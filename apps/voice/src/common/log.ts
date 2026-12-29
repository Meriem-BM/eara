// Ids, kinds and timings only: never what anyone said.

/** The error's name and code: its message may hold what was said. */
export function errorKind(error: unknown): Record<string, string> {
  if (!(error instanceof Error)) return { error: typeof error };
  const code = 'code' in error && typeof error.code === 'string' ? { code: error.code } : {};
  return { error: error.name, ...code };
}
