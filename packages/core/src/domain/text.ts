/**
 * Text folded for comparing in any language: the same letters whatever their Unicode form
 * (an accent typed as one character or two) or case.
 */
export const foldCase = (text: string): string => text.normalize('NFKC').toLocaleLowerCase('und');

/** The key two spellings of one name share: folded, its spacing collapsed. */
export const nameKey = (name: string): string => foldCase(name).trim().replace(/\s+/gu, ' ');
