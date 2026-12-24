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
  const pieces = Math.max(1, Math.ceil(line.length / maxLength));
  return Array.from({ length: pieces }, (_, index) =>
    line.slice(index * maxLength, (index + 1) * maxLength),
  );
}
