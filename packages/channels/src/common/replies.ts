import { type Answer, isEaraError, type Scope } from '@eara/core';

// What surrounds a reply: the messages before it, who may read it, and the reactions to it.

// ---- before ----------------------------------------------------------------

/** How many earlier messages in a chat the agent reads, to know what's going on. */
export const RECENT = 12;

/**
 * The messages just before a question, or none when the app won't list them for the bot.
 * They are context, not the question, so it's still answered.
 */
export async function recentOrNone<Line>(listing: Promise<Line[]>): Promise<Line[]> {
  try {
    return await listing;
  } catch (error) {
    if (isEaraError(error) && error.code === 'channel_unavailable') return [];
    throw error;
  }
}

// ---- where it goes ---------------------------------------------------------
//
// An answer in front of others may use only what all of them may see. What the asker alone
// may know, they get privately.

export const SENT_PRIVATELY = "I've sent you my answer in a direct message.";
export const CANT_SHARE_HERE = "I can't share that here; I've sent you what I know.";

export interface PlacedAnswer {
  answer: Answer;
  /** Who the answer was made for: the asker, or everyone listening. */
  scope: Scope;
  /** `here` for everyone to read, or to the asker alone. */
  where: 'here' | 'privately';
  /** The others should hear that something can't be shared with them. */
  heldBack: boolean;
}

/**
 * Asks, and says where the answer may go. `listenerIds` is everyone who would read it, the
 * asker included, or null when someone there isn't a member Eara knows.
 */
export async function placeAnswer(
  scope: Scope,
  listenerIds: string[] | null,
  ask: (scope: Scope, where: PlacedAnswer['where']) => Promise<Answer>,
): Promise<PlacedAnswer> {
  if (listenerIds === null) {
    return { answer: await ask(scope, 'privately'), scope, where: 'privately', heldBack: false };
  }
  if (listenerIds.length === 1) {
    return { answer: await ask(scope, 'here'), scope, where: 'here', heldBack: false };
  }

  const everyone = { ...scope, listenerIds };
  const shared = await ask(everyone, 'here');
  const forEveryone = { answer: shared, scope: everyone, where: 'here', heldBack: false } as const;
  if (!shared.abstained) return forEveryone;

  const own = await ask(scope, 'privately');
  if (own.abstained) return forEveryone;
  return { answer: own, scope, where: 'privately', heldBack: true };
}

// ---- reactions -------------------------------------------------------------
//
// A reaction on one of Eara's replies, read as feedback: a thumbs up or down, in any
// skin tone. Every other emoji says nothing about the answer.

const SKIN_TONE = /[\u{1F3FB}-\u{1F3FF}]|::skin-tone-\d/gu;
const HELPFUL = new Set(['👍', '+1', 'thumbsup']);
const UNHELPFUL = new Set(['👎', '-1', 'thumbsdown']);

/** True for 👍, false for 👎, null for anything else. Slack names them (`+1`), others draw them. */
export function helpfulFrom(emoji: string): boolean | null {
  const plain = emoji.replaceAll(SKIN_TONE, '').replaceAll('\u{FE0F}', '');
  if (HELPFUL.has(plain)) return true;
  if (UNHELPFUL.has(plain)) return false;
  return null;
}

/** How a sent reply is saved on its run, per channel, so a reaction to it finds the run. */
export const replyRef = {
  slack: (teamId: string, channel: string, ts: string) => `slack:${teamId}:${channel}:${ts}`,
  telegram: (chatId: string, messageId: string) => `telegram:${chatId}:${messageId}`,
  discord: (channelId: string, messageId: string) => `discord:${channelId}:${messageId}`,
};
