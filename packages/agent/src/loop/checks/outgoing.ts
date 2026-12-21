import type { SensitiveKind } from '@eara/core';
import { redactSecrets, repeatsVerbatim } from '@eara/guard';

// The last look at a reply before it goes out: no secret in it, nothing from someone's
// calendar in a group, and a word on what was left out of the asker's message.

/** How a change the last check made is traced. */
export const OUTPUT_CHECK = 'output check';

export type OutputChange = 'secret' | 'calendar' | 'noted';

/** A run of this many characters from a calendar item, in a group reply, is too much. */
const CALENDAR_RUN = 20;

const PRIVATE_ONLY = "I can't share that here: ask me in a private chat.";

const KIND_WORDS: Record<SensitiveKind, string> = {
  private_key: 'a private key',
  api_key: 'an API key',
  token: 'a token',
  card: 'a card number',
  iban: 'an IBAN',
  password: 'a password',
};

const listed = (words: string[]): string =>
  words.length <= 1
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;

export function checkOutgoing(
  reply: string,
  ctx: { shared: boolean; calendarTexts: readonly string[]; removed: readonly SensitiveKind[] },
): { answer: string; changed: OutputChange[] } {
  const changed: OutputChange[] = [];
  const redacted = redactSecrets(reply);
  let answer = redacted.text;
  if (redacted.kinds.length > 0) changed.push('secret');
  if (ctx.shared && ctx.calendarTexts.some((text) => repeatsVerbatim(answer, text, CALENDAR_RUN))) {
    answer = PRIVATE_ONLY;
    changed.push('calendar');
  }
  if (ctx.removed.length > 0 && answer !== '') {
    const words = listed([...new Set(ctx.removed)].map((kind) => KIND_WORDS[kind]));
    answer = `${answer}\n\n(I left out what looked like ${words}; I don't keep those.)`;
    changed.push('noted');
  }
  return { answer, changed };
}
