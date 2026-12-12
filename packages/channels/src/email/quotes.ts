// What a reply quotes is an earlier message: it either arrived on its own or was
// already stored, so it is dropped rather than remembered twice.

/** "On <date> <name> wrote:", which mail clients may wrap over two lines. */
const REPLY_HEADER = /^On .+(\n.*)?wrote:\s*$/m;
const ORIGINAL_MESSAGE = /^-{2,}\s*Original Message\s*-{2,}\s*$/im;

export function stripQuotedHistory(text: string): string {
  let kept = text.replace(/\r\n/g, '\n');
  for (const marker of [REPLY_HEADER, ORIGINAL_MESSAGE]) {
    const match = marker.exec(kept);
    if (match !== null) kept = kept.slice(0, match.index);
  }
  return kept
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('>'))
    .join('\n')
    .trim();
}
