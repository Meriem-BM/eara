/** Shorter words say nothing about where an answer comes from. */
const MIN_LETTERS = 3;

/**
 * Whether an answer says what memory found, rather than what people just said. It compares the
 * words, because the answer is spoken while it is written and names no source itself.
 */
export function restsOnMemory(
  { question, text }: { question: string; text: string },
  found: string,
  heard: readonly string[],
): boolean {
  const remembered = wordsOf(found);
  const said = wordsOf(heard.join('\n'));
  const asked = wordsOf(question);
  const told = [...wordsOf(text)].filter((word) => !asked.has(word));
  const onlyRemembered = told.filter((word) => remembered.has(word) && !said.has(word));
  const onlySaid = told.filter((word) => said.has(word) && !remembered.has(word));
  return onlyRemembered.length > onlySaid.length;
}

const wordsOf = (text: string): Set<string> =>
  new Set(
    [...text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)]
      .map(([word]) => word)
      .filter((word) => word.length >= MIN_LETTERS || /\p{N}/u.test(word)),
  );
