import type { ReplyReader, ReplyReading } from '@eara/core';
import { isTryAgain } from '../recover/try-again.ts';
import { decisionOf } from './approval-words.ts';

// A short reply read in any language. The word lists decide first, for free; the reader
// reads only what they don't know, and only a short reply. Whatever it can't place is
// not a yes: a missed yes is asked again, a false one changes something.

/** Longer than this is a message of its own, never only a yes; characters for scripts without spaces. */
const SHORT_REPLY = { words: 12, chars: 80 };

const isShort = (message: string) =>
  message.trim().split(/\s+/u).length <= SHORT_REPLY.words &&
  message.trim().length <= SHORT_REPLY.chars;

/** Could this be a yes or no: a plain one, or a short reply the reader may read. */
export const mayBeDecision = (replies: ReplyReader | undefined, message: string): boolean =>
  decisionOf(message) !== null || (replies !== undefined && isShort(message));

export async function readDecision(
  replies: ReplyReader | undefined,
  message: string,
): Promise<'yes' | 'no' | null> {
  const plain = decisionOf(message);
  if (plain !== null) return plain;
  const read = await readByModel(replies, message, 'decision');
  return read === 'yes' || read === 'no' ? read : null;
}

export async function readTryAgain(
  replies: ReplyReader | undefined,
  message: string,
): Promise<boolean> {
  return isTryAgain(message) || (await readByModel(replies, message, 'go_on')) === 'try_again';
}

async function readByModel(
  replies: ReplyReader | undefined,
  reply: string,
  expecting: 'decision' | 'go_on',
): Promise<ReplyReading> {
  if (replies === undefined || !isShort(reply)) return 'other';
  // Any failure of the reader (down, refused, nonsense) is the safe answer, by design: the
  // reply goes on as an ordinary message, which the asker sees answered as one.
  return replies.read({ reply, expecting }).catch((): ReplyReading => 'other');
}
