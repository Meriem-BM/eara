import type { Answering } from '@eara/agent';
import type { HandlerDeps, JobHandlers } from '../common/types/jobs.ts';
import { briefingHandler } from './handlers/briefing.ts';
import { discordMessageHandler } from './handlers/discord.ts';
import { assistantEmailHandler } from './handlers/email.ts';
import { meetingTranscriptHandler } from './handlers/meeting.ts';
import { shareKnowledgeHandler } from './handlers/share.ts';
import { slackMessageHandler } from './handlers/slack.ts';
import { telegramReplyHandler } from './handlers/telegram.ts';
import { createMailbox } from './mailbox.ts';

/** A handler for every kind of job this worker can run: one whose service is missing waits. */
export function createHandlers(deps: HandlerDeps): JobHandlers {
  const { telegram, email, recall, slack, discord, write, read, agent, assistants } = deps;
  const answering: Answering = { read, agent, assistants };

  const handlers: JobHandlers = { share_company_knowledge: shareKnowledgeHandler(write) };
  if (telegram !== null) {
    handlers.telegram_reply = telegramReplyHandler(telegram, answering);
    handlers.briefing = briefingHandler({
      ...deps,
      assistantAddress: email?.address ?? null,
      send: telegram.sendMessage,
    });
  }
  if (email !== null) {
    handlers.assistant_email = assistantEmailHandler(createMailbox(deps, email, answering));
  }
  if (recall !== null) handlers.meeting_transcript = meetingTranscriptHandler(recall, write);
  if (slack !== null) handlers.slack_message = slackMessageHandler(slack, deps, answering);
  if (discord !== null) {
    handlers.discord_message = discordMessageHandler(discord, deps, answering);
  }
  return handlers;
}
