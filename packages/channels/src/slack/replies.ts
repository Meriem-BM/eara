import type { Answer, ChatContext, Scope, SlackMessageJob } from '@eara/core';
import type { SlackAssistantDeps } from '../common/types/slack.ts';
import { formatAnswer } from '../common/utils/format-answer.ts';
import { replyRef } from '../common/utils/reaction.ts';
import { listenersOf } from './audience.ts';

// Where an answer to a mention goes. It may use only what everyone in the channel may
// see: when someone there isn't a member, or that leaves nothing, the asker gets it
// privately.

const SENT_PRIVATELY = "I've sent you my answer in a direct message.";
const CANT_SHARE_HERE = "I can't share that here; I've sent you what I know.";

/** Answers a mention in its thread, or privately when the channel may not read it. */
export async function answerInChannel(
  deps: SlackAssistantDeps,
  asked: {
    scope: Scope;
    token: string;
    botUserId: string;
    message: SlackMessageJob;
    question: string;
    context: ChatContext;
  },
): Promise<void> {
  const { scope, token, botUserId, message, question, context } = asked;
  const threadTs = message.threadTs ?? message.ts;
  const posting = { token, teamId: message.teamId };
  const toThread = (text: string) =>
    deps.slack.post(token, { channel: message.channel, text, threadTs });
  const answerInThread = (answer: Answer, answered: Scope) =>
    postAnswer(deps, { ...posting, scope: answered }, answer, {
      channel: message.channel,
      threadTs,
    });
  const answerAsker = async (answer: Answer) => {
    const channel = await deps.slack.openDm(token, message.user);
    await postAnswer(deps, { ...posting, scope }, answer, { channel });
  };

  const listenerIds = await listenersOf(deps, scope, token, message.channel, botUserId);
  // What goes to the asker by direct message can't ask them back: their answer would
  // come there, not in this thread.
  const privately = { ...context, repliesElsewhere: true };
  if (listenerIds === null) {
    await toThread(SENT_PRIVATELY);
    await answerAsker(await deps.answer(scope, question, privately));
    return;
  }
  if (listenerIds.length === 1) {
    await answerInThread(await deps.answer(scope, question, context), scope);
    return;
  }
  const sharedScope = { ...scope, listenerIds };
  const shared = await deps.answer(sharedScope, question, context);
  const own = shared.abstained ? await deps.answer(scope, question, privately) : null;
  if (own === null || own.abstained) {
    await answerInThread(shared, sharedScope);
    return;
  }
  await toThread(CANT_SHARE_HERE);
  await answerAsker(own);
}

/** Posts an answer, then tells its run which message it went out as. */
export async function postAnswer(
  deps: SlackAssistantDeps,
  posting: { scope: Scope; token: string; teamId: string },
  answer: Answer,
  where: { channel: string; threadTs?: string },
): Promise<void> {
  const ts = await deps.slack.post(posting.token, {
    ...where,
    text: formatAnswer(answer, 'slack'),
  });
  const ref = ts === null ? null : replyRef.slack(posting.teamId, where.channel, ts);
  await deps.sent(posting.scope, answer, ref);
}
