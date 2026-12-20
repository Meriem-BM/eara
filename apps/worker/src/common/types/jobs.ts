import type { Agent } from '@eara/agent';
import type {
  createEaraMailbox,
  DiscordClient,
  RecallClient,
  ResendClient,
  SlackApi,
  TelegramClient,
} from '@eara/channels';
import type {
  AgentLog,
  AssistantDirectory,
  AssistantStore,
  CalendarReader,
  ClaimedJob,
  Clock,
  ConnectionDirectory,
  EmailAskChecker,
  JobKind,
  JobPayload,
  JobStore,
  MeetingInviteDirectory,
  MeetingInviteStore,
  MemberDirectory,
  SlackDirectory,
  Telemetry,
} from '@eara/core';
import type { MemoryReader, MemoryWriter } from '@eara/memory';

/** A claimed job, its payload parsed. */
export interface Job<K extends JobKind> extends ClaimedJob {
  payload: JobPayload<K>;
}

export interface JobHandler<K extends JobKind> {
  run(job: Job<K>, progress: JobProgress): Promise<void>;
  /** After the last try failed: let whoever waits for it know. */
  giveUp?(job: Job<K>): Promise<void>;
}

export interface JobProgress {
  /** How far the run got, and the workspace once known; a retry starts from it. */
  save(state: unknown, workspaceId: string | null): Promise<void>;
}

/** The kinds this worker can run; the rest wait for a worker that can. */
export type JobHandlers = { [K in JobKind]?: JobHandler<K> };

export type Outcome = 'done' | 'retried' | 'failed';

export interface JobRunnerDeps {
  store: JobStore;
  handlers: JobHandlers;
  clock: Clock;
}

export type Mailbox = ReturnType<typeof createEaraMailbox>;

/** Everything the handlers are built from; each takes only the part it uses. */
export interface HandlerDeps {
  write: MemoryWriter;
  read: MemoryReader;
  assistants: AssistantStore;
  directory: AssistantDirectory;
  members: MemberDirectory;
  connections: ConnectionDirectory;
  /** Does an email ask the assistant something? */
  emailAsk: EmailAskChecker;
  /** Meeting invitations the assistant receives. */
  invites: MeetingInviteStore;
  inviters: MeetingInviteDirectory;
  /** The services handlers answer through: null until their settings are there. */
  telegram: TelegramClient | null;
  /** Eara's mail: the Resend client, and its one address. */
  email: { client: ResendClient; address: string } | null;
  recall: RecallClient | null;
  /** Companies' Slacks: what Eara says there, and which company each is. */
  slack: { api: SlackApi; installs: SlackDirectory } | null;
  /** The Discord bot, and the secret members' link codes are signed with. */
  discord: { client: DiscordClient; linkSecret: string } | null;
  /** Who answers questions: the agent (ASK_ENGINE=agent), or null for ask's fixed pipeline. */
  agent: Agent | null;
  /** Members' calendars for briefings; null when Google isn't set up. */
  calendar: CalendarReader | null;
  /** The agent's runs: which message each reply went out as, for reactions to find. */
  agentLog: AgentLog;
  /** Where reactions to replies go; null when Langfuse isn't set up. */
  telemetry: Telemetry | null;
  clock: Clock;
}

/** What Eara's mailbox reads, writes and files mail with. */
export type MailboxDeps = Pick<
  HandlerDeps,
  | 'write'
  | 'read'
  | 'assistants'
  | 'directory'
  | 'members'
  | 'connections'
  | 'emailAsk'
  | 'invites'
  | 'inviters'
>;

/** What a chat channel's messages need: linking accounts and keeping what is said. */
export interface ChatDeps {
  write: Pick<MemoryWriter, 'linkChannel' | 'bufferMessage'>;
  connections: ConnectionDirectory;
}
