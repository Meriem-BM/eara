export const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''))
    .filter((word) => word !== '');

export const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** The transcriber may change case or punctuation between the early and the final turn. */
export const sameWords = (a: string, b: string): boolean => lettersOf(a) === lettersOf(b);

const lettersOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
