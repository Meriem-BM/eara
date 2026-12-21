import type { Scope, SlackMessageJob } from '@eara/core';
import type { SlackAssistantDeps, SlackOutcome, SlackProgress } from '../common/types/slack.ts';
import { contextOf } from './context.ts';
import { memberOf, reactorOf } from './members.ts';
import { remember, withoutMention } from './remember.ts';
import { answerInChannel, postAnswer } from './replies.ts';

// Eara in a company's Slack. Everything people write where it is invited is kept;
// a direct message may be answered; in a channel, only a message that mentions it.

const MEMBERS_ONLY = 'I only work with the people of the company that added me to this Slack.';
const HELLO = 'Hi! What can I do for you?';

export const createSlackAssistant = (deps: SlackAssistantDeps) => ({
  /** Who reacted to a reply, as the member they are; null for anyone else. */
  reactor: (teamId: string, user: string) => reactorOf(deps, teamId, user),
  /**
   * Keeps the message, then answers it when asked. `save` records that it was kept,
   * so a retry after a failure only answers.
   */
  handle: async (
    message: SlackMessageJob,
    progress: SlackProgress,
    save: (progress: SlackProgress, workspaceId: string) => Promise<void>,
  ): Promise<SlackOutcome> => {
    const install = await deps.installs.find(message.teamId);
    if (install === null) return 'unknown_slack';
    const { workspaceId, botToken: token } = install;
    if (message.user === install.botUserId) return 'ignored';
    const sender = await deps.slack.user(token, message.user);
    if (sender.bot) return 'ignored';
    const personId = await memberOf(deps, workspaceId, sender);

    const direct = message.channelType === 'im';
    if (direct && personId === null) {
      await deps.slack.post(token, { channel: message.channel, text: MEMBERS_ONLY });
      return 'not_member';
    }
    const ref = `${message.teamId}:${message.channel}`;
    if (!progress.remembered) {
      const owner = direct && personId !== null ? personId : install.installerId;
      await remember(deps, { workspaceId, personId: owner }, message, sender, token);
      await save({ remembered: true }, workspaceId);
    }
    if (personId === null) return 'remembered';
    const asked: Asked = {
      message,
      token,
      botUserId: install.botUserId,
      scope: { workspaceId, personId },
      ref,
    };
    return direct ? answerDirect(deps, asked) : answerMention(deps, asked);
  },
});

/** A member's message Eara may answer, and where it came from. */
interface Asked {
  message: SlackMessageJob;
  token: string;
  botUserId: string;
  scope: Scope;
  /** The conversation, as the agent knows it: team and channel. */
  ref: string;
}

async function answerDirect(deps: SlackAssistantDeps, asked: Asked): Promise<SlackOutcome> {
  const { message, token, botUserId, scope, ref } = asked;
  const text = message.text.replaceAll(`<@${botUserId}>`, '').trim();
  if (text === '') {
    await deps.slack.post(token, { channel: message.channel, text: HELLO });
    return 'answered';
  }
  const context = await contextOf(deps, { token, botUserId, message, ref });
  const answer = await deps.reply(scope, text, context);
  if (answer === null) return 'remembered';
  await postAnswer(deps, { scope, token, teamId: message.teamId }, answer, {
    channel: message.channel,
  });
  return 'answered';
}

/** In a channel, only a message that mentions Eara is answered, in its thread. */
async function answerMention(deps: SlackAssistantDeps, asked: Asked): Promise<SlackOutcome> {
  const { message, token, botUserId, scope, ref } = asked;
  const question = withoutMention(message.text, botUserId);
  if (question === null) return 'remembered';
  if (question === '') {
    const threadTs = message.threadTs ?? message.ts;
    await deps.slack.post(token, { channel: message.channel, text: HELLO, threadTs });
    return 'answered';
  }
  const context = await contextOf(deps, { token, botUserId, message, ref });
  await answerInChannel(deps, { scope, token, botUserId, message, question, context });
  return 'answered';
}
