import { foldCase } from '@eara/core';

export const wordsOf = (text: string): string[] =>
  foldCase(text)
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''))
    .filter((word) => word !== '');

export const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** The transcriber may change case or punctuation between the early and the final turn. */
export const sameWords = (a: string, b: string): boolean => lettersOf(a) === lettersOf(b);

const lettersOf = (text: string) => foldCase(text).replace(/[^\p{L}\p{M}\p{N}]/gu, '');
