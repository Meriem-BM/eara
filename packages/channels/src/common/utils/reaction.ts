// A reaction on one of Eara's replies, read as feedback: a thumbs up or down, in any
// skin tone; every other emoji says nothing about the answer.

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
