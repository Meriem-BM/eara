import type { Answering } from '@eara/agent';
import type { HandlerDeps, JobHandlers } from '../common/types/jobs.ts';
import { briefingHandler } from './handlers/briefing.ts';
import { discordMessageHandler } from './handlers/discord.ts';
import { assistantEmailHandler } from './handlers/email.ts';
import { meetingTranscriptHandler } from './handlers/meeting.ts';
import { replyReactionHandler } from './handlers/reaction.ts';
import { shareKnowledgeHandler } from './handlers/share.ts';
import { slackMessageHandler } from './handlers/slack.ts';
import { telegramReplyHandler } from './handlers/telegram.ts';
import { createMailbox } from './mailbox.ts';
import { recordReplies } from './reply-log.ts';

/** A handler for every kind of job this worker can run: one whose service is missing waits. */
export function createHandlers(deps: HandlerDeps): JobHandlers {
  const { telegram, email, recall, slack, discord, write, read, agent, assistants } = deps;
  const answering: Answering = { read, agent, assistants };
  const sent = recordReplies(deps.agentLog);

  const handlers: JobHandlers = { share_company_knowledge: shareKnowledgeHandler(write) };
  if (telegram !== null) {
    handlers.telegram_reply = telegramReplyHandler(telegram, answering, sent);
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
  const slackAssistant = slack === null ? null : slackMessageHandler(slack, deps, answering, sent);
  if (slackAssistant !== null) handlers.slack_message = slackAssistant.handler;
  if (discord !== null) {
    handlers.discord_message = discordMessageHandler(discord, deps, answering, sent);
  }
  handlers.reply_reaction = replyReactionHandler({
    connections: deps.connections,
    slackMember: slackAssistant?.memberOf ?? null,
    agentLog: deps.agentLog,
    telemetry: deps.telemetry,
  });
  return handlers;
}
