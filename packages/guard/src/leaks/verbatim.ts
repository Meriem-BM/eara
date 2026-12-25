/**
 * True when `said` repeats `run` characters in a row of `source`, case aside: a reply that
 * quotes a private text rather than speaking about it.
 */
export function repeatsVerbatim(said: string, source: string, run: number): boolean {
  const haystack = said.toLowerCase();
  const text = source.toLowerCase();
  for (let start = 0; start + run <= text.length; start += 1) {
    if (haystack.includes(text.slice(start, start + run))) return true;
  }
  return false;
}
