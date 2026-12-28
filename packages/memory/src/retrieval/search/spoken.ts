import { foldCase, type QueryPlan } from '@eara/core';

/** A capitalized word that isn't the first of its sentence: a name, most likely. */
const NAME_IN_TEXT = /(?<![.!?]\s|^)\b\p{Lu}[\p{L}\p{N}-]{2,}/gu;
const ABOUT_THE_ASKER = /\b(I|me|my|mine)\b/;

export const namesIn = (text: string): string[] => [...new Set(text.match(NAME_IN_TEXT) ?? [])];

/**
 * What to search for, from the words alone. A model finds no better answers with a plan of its
 * own, and in a meeting people hear the second it takes as silence.
 */
export function planFromWords(question: string, people: readonly string[]): QueryPlan {
  const words = new Set(foldCase(question).split(/[^\p{L}\p{M}\p{N}-]+/u));
  const isNamed = (person: string) => words.has(foldCase(person).split(' ')[0] ?? '');
  return {
    searchText: question,
    entities: namesIn(question),
    people: [...people.filter(isNamed), ...(ABOUT_THE_ASKER.test(question) ? ['me'] : [])],
    conversations: [],
    kinds: [],
    timeRef: {},
    // What it finds says which version is the newest, so an older one doesn't mislead.
    wantsHistory: true,
    wantsWording: false,
  };
}
