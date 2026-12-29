import type { SlackMessageJob, SlackWelcomeJob } from '@eara/core';
import { INTERVIEW } from '../onboarding/constants/questions.ts';
import type { InterviewStore } from '../onboarding/types/store.ts';
import { welcome } from '../onboarding/welcome.ts';
import { answerDirect, answerMention, apologizeFor } from './answer.ts';
import { remember } from './conversation.ts';
import { memberOf, namesIn, reactorOf } from './people.ts';
import { readableText } from './text.ts';
import type { SlackAssistantDeps, SlackOutcome, SlackProgress } from './types/assistant.ts';

// Eara in a company's Slack. Everything people write where it is invited is kept. A direct
// message may be answered, and in a channel, only a message that mentions it.

const MEMBERS_ONLY = 'I only work with the people of the company that added me to this Slack.';

export const createSlackAssistant = (deps: SlackAssistantDeps) => ({
  /** Who reacted to a reply, as the member they are, or null for anyone else. */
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
    const { workspaceId, installerId, botToken: token, botUserId } = install;
    if (message.user === botUserId) return 'ignored';
    const sender = await deps.slack.user(token, message.user);
    if (sender.bot) return 'ignored';

    const personId = await memberOf(deps, workspaceId, sender);
    const direct = message.channelType === 'im';
    if (direct && personId === null) {
      await deps.slack.post(token, { channel: message.channel, text: MEMBERS_ONLY });
      return 'not_member';
    }

    const nameOf = namesIn(deps, { token, botUserId, botName: 'Eara' });
    if (!progress.remembered) {
      const owner = { workspaceId, personId: direct && personId !== null ? personId : installerId };
      const kept = { ...message, text: await readableText(message.text, nameOf) };
      await remember(deps, owner, kept, sender, token);
      await save({ remembered: true }, workspaceId);
    }
    if (personId === null) return 'remembered';

    const asked = { message, scope: { workspaceId, personId }, token, botUserId, nameOf };
    return direct ? answerDirect(deps, asked) : answerMention(deps, asked);
  },

  /** After the last try failed: tells a member who asked. */
  apologize: async (message: SlackMessageJob): Promise<void> => {
    const install = await deps.installs.find(message.teamId);
    if (install === null) return;
    const { workspaceId, botToken: token, botUserId } = install;
    const sender = await deps.slack.user(token, message.user);
    if (sender.bot || (await memberOf(deps, workspaceId, sender)) === null) return;
    await apologizeFor(deps, { message, token, botUserId });
  },
});

/** Greets whoever added Eara to their Slack, in a direct message. */
export async function welcomeToSlack(
  deps: Pick<SlackAssistantDeps, 'slack' | 'installs'> & {
    interview: Pick<InterviewStore, 'load'>;
  },
  { teamId, user }: SlackWelcomeJob,
): Promise<'welcomed' | 'unknown_slack'> {
  const install = await deps.installs.find(teamId);
  // Removed again before this ran.
  if (install === null) return 'unknown_slack';
  const { workspaceId, installerId: personId, botToken: token } = install;
  const view = await deps.interview.load({ workspaceId, personId });
  const channel = await deps.slack.openDm(token, user);
  await deps.slack.post(token, { channel, text: welcome(view, INTERVIEW.onTheWeb) });
  return 'welcomed';
}
