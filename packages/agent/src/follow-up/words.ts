// Splits what was said and written into words and sentences.

export const wordsIn = (text: string): string[] =>
  [...text.matchAll(/\p{L}[\p{L}\p{N}]*/gu)].map(([word]) => word);

export const sentencesIn = (text: string): string[] =>
  text
    .split(/(?<=[.!?:])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');
