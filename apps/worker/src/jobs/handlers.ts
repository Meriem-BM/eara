import type { Answering } from '@eara/agent';
import type { HandlerDeps, JobHandlers } from '../common/types/jobs.ts';
import { briefingHandler } from './handlers/briefing.ts';
import { assistantEmailHandler } from './handlers/email.ts';
import { meetingTranscriptHandler } from './handlers/meeting.ts';
import { shareKnowledgeHandler } from './handlers/share.ts';
import { telegramReplyHandler } from './handlers/telegram.ts';
import { createMailbox } from './mailbox.ts';

/** A handler for every kind of job this worker can run: one whose service is missing waits. */
export function createHandlers(deps: HandlerDeps): JobHandlers {
  const { telegram, resend, recall, write, read, agent, assistants } = deps;
  const answering: Answering = { read, agent, assistants };

  const handlers: JobHandlers = { share_company_knowledge: shareKnowledgeHandler(write) };
  if (telegram !== null) {
    handlers.telegram_reply = telegramReplyHandler(telegram, answering);
    handlers.briefing = briefingHandler({ ...deps, send: telegram.sendMessage });
  }
  if (resend !== null) {
    handlers.assistant_email = assistantEmailHandler(createMailbox(deps, resend, answering));
  }
  if (recall !== null) handlers.meeting_transcript = meetingTranscriptHandler(recall, write);
  return handlers;
}
