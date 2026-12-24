import { en, type Wording } from './en.ts';
import { fr } from './fr.ts';

// The AI writes the conversation. Code only writes what must be true, and those lines are
// here, in each language. To add a language, copy fr.ts and list it below.

export type { Wording };

const WORDINGS: Readonly<Record<string, Wording>> = { en, fr };

/** The company's own language, or English when we don't have it yet. */
export const wordingFor = ([first = 'en']: readonly string[]): Wording => WORDINGS[first] ?? en;
