// What GitHub returns, as lines a person could read and Eara can quote. Quotes are checked
// letter by letter, so the text keeps none of JSON's escapes.

type Json = Record<string, unknown>;

/** Each result on its own when GitHub returned several, or the whole when it didn't. */
export function readable(text: string): string[] {
  const value = parsed(text);
  if (value === undefined) return [text];
  const results = Array.isArray(value) ? value : (resultsIn(value) ?? [value]);
  return results.map((each) => linesOf(each).join('\n')).filter((each) => each !== '');
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** A search gives a count beside its results. A single issue has lists too, but no count. */
function resultsIn(value: unknown): unknown[] | null {
  if (!isObject(value) || !('total_count' in value || 'totalCount' in value)) return null;
  return Object.values(value).find((each) => Array.isArray(each)) ?? null;
}

/** `title: Login fails`, with what belongs to a key indented below it. */
function linesOf(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) {
    return value.flatMap((each) =>
      linesOf(each).map((line, at) => (at === 0 ? `- ${line}` : `  ${line}`)),
    );
  }
  if (!isObject(value)) return [String(value)];
  return Object.entries(value).flatMap(([key, each]) => {
    const lines = isNoise(key) ? [] : linesOf(each);
    if (lines.length === 0) return [];
    if (typeof each !== 'object') return [`${key}: ${lines[0]}`];
    return [`${key}:`, ...lines.map((line) => `  ${line}`)];
  });
}

/** Ids and links meant for programs. The link a person would open is `html_url`. */
const isNoise = (key: string) =>
  key === 'id' || key === 'node_id' || (key.endsWith('url') && key !== 'html_url');

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
