import type { Confirmation, ConfirmationReader } from '@eara/core';
import { matchDecision, matchTryAgain } from './match.ts';

// Works out what a short reply means, in any language. We check the known phrases first,
// then ask a small model. If neither is sure, it is not a yes, because a wrong yes could
// change something the person didn't agree to.

/**
 * Anything longer is a normal message. We count characters too, because some languages
 * don't put spaces between words.
 */
const SHORT_REPLY = { words: 12, chars: 80 };

const isShort = (message: string) =>
  message.trim().split(/\s+/u).length <= SHORT_REPLY.words &&
  message.trim().length <= SHORT_REPLY.chars;

/** A quick check that never calls the model. */
export const mayBeDecision = (replies: ConfirmationReader | undefined, message: string): boolean =>
  matchDecision(message) !== null || (replies !== undefined && isShort(message));

export async function readDecision(
  replies: ConfirmationReader | undefined,
  message: string,
): Promise<'yes' | 'no' | null> {
  const plain = matchDecision(message);
  if (plain !== null) return plain;
  const read = await readByModel(replies, message, 'decision');
  return read === 'yes' || read === 'no' ? read : null;
}

export async function readTryAgain(
  replies: ConfirmationReader | undefined,
  message: string,
): Promise<boolean> {
  return matchTryAgain(message) || (await readByModel(replies, message, 'go_on')) === 'try_again';
}

async function readByModel(
  replies: ConfirmationReader | undefined,
  reply: string,
  expecting: 'decision' | 'go_on',
): Promise<Confirmation> {
  if (replies === undefined || !isShort(reply)) return 'other';
  // If the model fails, treat the reply as a normal message. That way nothing gets
  // approved by mistake.
  return replies.read({ reply, expecting }).catch((): Confirmation => 'other');
}
