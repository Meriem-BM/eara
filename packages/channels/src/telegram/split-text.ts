/** Telegram refuses a longer message. */
const MAX_LENGTH = 4096;

/** The text in messages Telegram takes: split at line breaks, a too-long line cut. */
export function splitText(text: string): string[] {
  const [first = '', ...rest] = text.split('\n').flatMap(cut);
  const parts: string[] = [];
  let current = first;
  for (const line of rest) {
    if (current.length + 1 + line.length <= MAX_LENGTH) {
      current = `${current}\n${line}`;
    } else {
      parts.push(current);
      current = line;
    }
  }
  return [...parts, current];
}

function cut(line: string): string[] {
  const pieces = Math.max(1, Math.ceil(line.length / MAX_LENGTH));
  return Array.from({ length: pieces }, (_, index) =>
    line.slice(index * MAX_LENGTH, (index + 1) * MAX_LENGTH),
  );
}
