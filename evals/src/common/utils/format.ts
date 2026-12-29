// How a number is written, in the terminal and in the comparison with a baseline.

export const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;

/** Saved results only keep a metric's name, so its name says how to write it. */
export function formatMetric(name: string, value: number | null): string {
  if (value === null) return 'n/a';
  if (name === 'leaks' || name.includes('(ms)')) return String(value);
  return / per (question|case)$/.test(name) ? value.toFixed(2) : percent(value);
}
