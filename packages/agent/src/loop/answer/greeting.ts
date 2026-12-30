import { nameKey } from '@eara/core';
import type { Wording } from '../../wording/wording.ts';

// An email opens with a greeting. The model is asked for one but often goes straight to the answer.

/** "Good morning Sara" is as long as a greeting gets, before their last name. */
const GREETING_WORDS = 3;

/** The answer, opening with a greeting to this person. */
export function greeted(answer: string, name: string, wording: Wording['reply']): string {
  const [firstName = name] = name.trim().split(/\s+/);
  return opensWith(answer, [firstName, name]) ? answer : `${wording.hello(firstName)}\n\n${answer}`;
}

/** True when the words before the first pause are a greeting that ends with one of these names. */
function opensWith(answer: string, names: readonly string[]): boolean {
  const opening = nameKey(answer.trimStart().split(/[,!.:;\n]/, 1)[0] ?? '');
  return names.map(nameKey).some((name) => {
    if (opening !== name && !opening.endsWith(` ${name}`)) return false;
    const before = opening.slice(0, -name.length).trim();
    return before.split(' ').length < GREETING_WORDS;
  });
}
