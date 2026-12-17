// Structured logs, one JSON object per line. Callers pass ids, counts, timings and
// error names only, never content.

export type LogFields = Record<string, string | number | boolean>;

export function logInfo(msg: string, fields: LogFields = {}): void {
  console.log(JSON.stringify({ level: 'info', msg, ...fields }));
}

export function logError(msg: string, fields: LogFields = {}): void {
  console.error(JSON.stringify({ level: 'error', msg, ...fields }));
}
