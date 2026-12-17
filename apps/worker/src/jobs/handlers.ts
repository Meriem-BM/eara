import { type Agent, type Answering, answerQuestion } from '@eara/agent';
import {
  createEaraMailbox,
  type RecallClient,
  type ResendClient,
  type TelegramClient,
} from '@eara/channels';
import type {
  AssistantDirectory,
  AssistantStore,
  CalendarReader,
  Clock,
  ConnectionDirectory,
  EmailAskChecker,
  JobKind,
  MeetingInviteDirectory,
  MeetingInviteStore,
  MemberDirectory,
} from '@eara/core';
import type { MemoryReader, MemoryWriter } from '@eara/memory';
import { briefingJobs } from '../briefing/run.ts';
import { assistantEmailJobs } from './email.ts';
import { meetingTranscriptJobs } from './meeting.ts';
import type { JobHandler } from './runner.ts';
import { shareCompanyKnowledgeJobs } from './share.ts';
import { telegramReplyJobs } from './telegram.ts';

export interface JobHandlerDeps {
  write: MemoryWriter;
  read: MemoryReader;
  /** Who answers questions: the agent (ASK_ENGINE=agent), or null for ask's fixed pipeline. */
  agent: Agent | null;
  assistants: AssistantStore;
  directory: AssistantDirectory;
  members: MemberDirectory;
  connections: ConnectionDirectory;
  emailAsk: EmailAskChecker;
  /** Members' calendars for briefings; null when Google isn't set up. */
  calendar: CalendarReader | null;
  clock: Clock;
  /** Meeting invitations the assistant's email receives. */
  invites: MeetingInviteStore;
  inviters: MeetingInviteDirectory;
  /** Each channel the worker can reach; a job kind without its channel waits. */
  telegram: TelegramClient | null;
  resend: ResendClient | null;
  recall: RecallClient | null;
}

/** The handler for every kind of job this worker can run. */
export function createJobHandlers(deps: JobHandlerDeps): Partial<Record<JobKind, JobHandler>> {
  const answering: Answering = {
    read: deps.read,
    agent: deps.agent,
    assistants: deps.assistants,
  };
  const { telegram, resend, recall } = deps;
  // Needs no channel: it only changes who can see what.
  const handlers: Partial<Record<JobKind, JobHandler>> = {
    share_company_knowledge: shareCompanyKnowledgeJobs(deps.write),
  };
  if (telegram !== null) {
    handlers.telegram_reply = telegramReplyJobs(telegram, answering);
    handlers.briefing = briefingJobs({
      directory: deps.directory,
      assistants: deps.assistants,
      read: deps.read,
      calendar: deps.calendar,
      clock: deps.clock,
      send: (chatId, text) => telegram.sendMessage(chatId, text),
    });
  }
  if (resend !== null) handlers.assistant_email = emailHandler(deps, resend, answering);
  if (recall !== null) handlers.meeting_transcript = meetingTranscriptJobs(recall, deps.write);
  return handlers;
}

function emailHandler(
  deps: JobHandlerDeps,
  resend: ResendClient,
  answering: Answering,
): JobHandler {
  const mailbox = createEaraMailbox({
    resend,
    sender: resend,
    assistants: deps.directory,
    members: deps.members,
    connections: deps.connections,
    link: (scope, request) => deps.write.linkChannel(scope, request),
    buffer: (connection, message) => deps.write.bufferMessage(connection, message),
    drain: (target) => deps.write.drainThread(target),
    people: (scope, participants) => deps.read.matchParticipants(scope, participants),
    identity: async (scope) => {
      const assistant = await deps.assistants.get(scope);
      return { name: assistant.name, company: assistant.company };
    },
    asks: deps.emailAsk,
    invites: deps.invites,
    inviters: deps.inviters,
    answer: (scope, input) =>
      answerQuestion(answering, {
        scope,
        surface: 'email',
        origin: 'email',
        channelRef: input.threadRef,
        question: input.question,
      }),
  });
  return assistantEmailJobs(mailbox);
}
