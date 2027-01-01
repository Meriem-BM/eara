import type { Answering } from '@eara/agent';
import type { HandlerDeps, JobHandlers } from '../common/types/jobs.ts';
import { createMeetingEmails } from '../meetings/emails.ts';
import { briefingHandler } from './handlers/briefing.ts';
import { confirmPeopleHandler } from './handlers/confirm.ts';
import { discordMessageHandler } from './handlers/discord.ts';
import { assistantEmailHandler } from './handlers/email.ts';
import { exportHandler } from './handlers/export.ts';
import { followUpHandler } from './handlers/follow-up.ts';
import { teamInvitationHandler } from './handlers/invitation.ts';
import { meetingMissedHandler, meetingTranscriptHandler } from './handlers/meeting.ts';
import { meetingNotesHandler, personalNotesHandler } from './handlers/notes.ts';
import { replyReactionHandler } from './handlers/reaction.ts';
import { shareKnowledgeHandler } from './handlers/share.ts';
import { slackMessageHandler, slackWelcomeHandler } from './handlers/slack.ts';
import { teammateMessageHandler } from './handlers/teammate.ts';
import { telegramReplyHandler } from './handlers/telegram.ts';
import { createMailbox } from './mailbox.ts';
import { createPersonal } from './personal.ts';
import { createTell } from './tell.ts';

/** A handler for every kind of job this worker can run: none for a service that isn't set up. */
export function createHandlers(deps: HandlerDeps): JobHandlers {
  const { telegram, email, recall, slack, discord, write, agent, assistants } = deps;
  const answering: Answering = { agent, assistants };

  const tell = createTell(deps);
  const personal = createPersonal({ ...deps, tell });
  const handlers: JobHandlers = {
    share_company_knowledge: shareKnowledgeHandler(write),
    teammate_message: teammateMessageHandler(deps.team, personal),
    confirm_people: confirmPeopleHandler({ ...deps, tell }),
    meeting_notes: meetingNotesHandler(deps),
    follow_up: followUpHandler({ ...deps, personal }),
    personal_notes: personalNotesHandler({
      ...deps,
      personal,
      tell,
      answering: { agent: deps.agent, assistants },
    }),
  };
  if (telegram !== null) {
    handlers.telegram_reply = telegramReplyHandler(telegram, answering, deps.agentLog);
    handlers.briefing = briefingHandler({
      ...deps,
      assistantAddress: email?.address ?? null,
      send: telegram.sendMessage,
    });
  }
  if (email !== null) {
    handlers.assistant_email = assistantEmailHandler(createMailbox(deps, email, answering));
    handlers.personal_export = exportHandler(deps, email, tell);
    handlers.team_invitation = teamInvitationHandler(deps, email);
  }
  const meetingEmails = email && createMeetingEmails(deps, email);
  if (meetingEmails !== null) handlers.meeting_missed = meetingMissedHandler(meetingEmails);
  if (recall !== null) {
    handlers.meeting_transcript = meetingTranscriptHandler({
      ...deps,
      recall,
      emails: meetingEmails,
    });
  }
  const slackMessages =
    slack === null ? null : slackMessageHandler(slack, deps, answering, deps.agentLog);
  if (slackMessages !== null) handlers.slack_message = slackMessages.handler;
  if (slack !== null) handlers.slack_welcome = slackWelcomeHandler(slack, assistants);
  if (discord !== null) {
    handlers.discord_message = discordMessageHandler(discord, deps, answering, deps.agentLog);
  }
  handlers.reply_reaction = replyReactionHandler({
    connections: deps.connections,
    slackMember: slackMessages?.memberOf ?? null,
    agentLog: deps.agentLog,
    telemetry: deps.telemetry,
  });
  return handlers;
}
