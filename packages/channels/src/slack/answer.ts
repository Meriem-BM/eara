import type { Answer, Scope, SlackMessageJob } from '@eara/core';
import { COULD_NOT_ANSWER, formatAnswer } from '../common/format-answer.ts';
import { CANT_SHARE_HERE, placeAnswer, SENT_PRIVATELY } from '../common/place-answer.ts';
import { replyRef } from '../common/reaction.ts';
import { contextOf } from './conversation.ts';
import { listenersOf } from './people.ts';
import { readableText } from './text.ts';
import type { Asked, SlackAssistantDeps, SlackOutcome } from './types.ts';

const HELLO = 'Hi! What can I do for you?';

/** Where a reply is posted: a chat, or a thread in it. */
interface Where {
  channel: string;
  threadTs?: string;
}

/** A direct message is answered there, unless it was only a note. */
export async function answerDirect(deps: SlackAssistantDeps, asked: Asked): Promise<SlackOutcome> {
  const { message, scope, token, botUserId, nameOf } = asked;
  const here = { channel: message.channel };
  const text = message.text.replaceAll(mentionOf(botUserId), '').trim();
  if (text === '') {
    await deps.slack.post(token, { ...here, text: HELLO });
    return 'answered';
  }

  const context = await contextOf(deps, asked);
  const answer = await deps.reply(scope, await readableText(text, nameOf), context);
  if (answer === null) return 'remembered';
  await postAnswer(deps, asked, scope, answer, here);
  return 'answered';
}

/** In a channel, only a message that mentions Eara is answered, in its thread. */
export async function answerMention(deps: SlackAssistantDeps, asked: Asked): Promise<SlackOutcome> {
  const { message, token, botUserId, nameOf } = asked;
  const mention = mentionOf(botUserId);
  if (!message.text.includes(mention)) return 'remembered';

  const thread = threadOf(message);
  const text = message.text.replaceAll(mention, '').trim();
  if (text === '') {
    await deps.slack.post(token, { ...thread, text: HELLO });
    return 'answered';
  }
  await answerInThread(deps, asked, await readableText(text, nameOf), thread);
  return 'answered';
}

/** Answers in the thread, or by direct message what not everyone in the channel may see. */
async function answerInThread(
  deps: SlackAssistantDeps,
  asked: Asked,
  question: string,
  thread: Where,
): Promise<void> {
  const { message, token } = asked;
  const context = await contextOf(deps, asked);
  const placed = await placeAnswer(asked.scope, await listenersOf(deps, asked), (scope, where) =>
    // Told privately, they can't be asked back: their answer wouldn't come to this thread.
    deps.answer(
      scope,
      question,
      where === 'here' ? context : { ...context, repliesElsewhere: true },
    ),
  );
  const { answer, scope, where, heldBack } = placed;
  if (where === 'here') return postAnswer(deps, asked, scope, answer, thread);

  await deps.slack.post(token, { ...thread, text: heldBack ? CANT_SHARE_HERE : SENT_PRIVATELY });
  const channel = await deps.slack.openDm(token, message.user);
  await postAnswer(deps, asked, scope, answer, { channel });
}

/** Posts an answer, then tells its run which message it went out as. */
async function postAnswer(
  deps: SlackAssistantDeps,
  { token, message }: Asked,
  scope: Scope,
  answer: Answer,
  where: Where,
): Promise<void> {
  const ts = await deps.slack.post(token, { ...where, text: formatAnswer(answer, 'slack') });
  const ref = ts === null ? null : replyRef.slack(message.teamId, where.channel, ts);
  await deps.sent(scope, answer, ref);
}

/** Says it couldn't answer, where it was asked. Nothing for a message that asked nothing. */
export async function apologizeFor(
  deps: Pick<SlackAssistantDeps, 'slack'>,
  { message, token, botUserId }: Pick<Asked, 'message' | 'token' | 'botUserId'>,
): Promise<void> {
  const direct = message.channelType === 'im';
  if (!direct && !message.text.includes(mentionOf(botUserId))) return;

  const where = direct ? { channel: message.channel } : threadOf(message);
  await deps.slack.post(token, { ...where, text: COULD_NOT_ANSWER });
}

const threadOf = ({ channel, threadTs, ts }: SlackMessageJob): Where => ({
  channel,
  threadTs: threadTs ?? ts,
});

/** Eara's name in a message, as Slack writes it. */
const mentionOf = (botUserId: string) => `<@${botUserId}>`;
