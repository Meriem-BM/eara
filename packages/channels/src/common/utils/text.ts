/** "A", "A and B", "A, B and C". */
export function listed(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * The text in messages of at most `maxLength`: split at line breaks, a too-long line cut.
 * Never an empty one, since the chat apps refuse it.
 */
export function splitText(text: string, maxLength: number): string[] {
  const [first = '', ...rest] = text.split('\n').flatMap((line) => cut(line, maxLength));
  const parts: string[] = [];
  let current = first;
  for (const line of rest) {
    if (current.length + 1 + line.length <= maxLength) {
      current = `${current}\n${line}`;
    } else {
      parts.push(current);
      current = line;
    }
  }
  return [...parts, current].filter((part) => part.trim() !== '');
}

function cut(line: string, maxLength: number): string[] {
  const pieces: string[] = [];
  let from = 0;
  do {
    const piece = line.slice(from, from + maxLength);
    // Half an emoji at the end goes to the next piece, with its other half.
    const whole = from + piece.length < line.length ? piece.replace(/[\uD800-\uDBFF]$/, '') : piece;
    pieces.push(whole);
    from += whole.length;
  } while (from < line.length);
  return pieces;
}
