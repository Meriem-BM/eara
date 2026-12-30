export const foldCase = (text: string): string => text.normalize('NFKC').toLocaleLowerCase('und');

export const wordsOf = (text: string): string[] =>
  foldCase(text)
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''))
    .filter((word) => word !== '');

export const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Speech to text may change case or punctuation between the early and the final turn. */
export const sameWords = (a: string, b: string): boolean => lettersOf(a) === lettersOf(b);

const lettersOf = (text: string) => foldCase(text).replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Takes a list's lines in turn, so the same one isn't said twice in a row. */
export function inTurn(lines: readonly [string, ...string[]]): () => string {
  let next = 0;
  return () => {
    const line = lines[next % lines.length] ?? lines[0];
    next += 1;
    return line;
  };
}
