import type { Agent, FollowUpModels } from '@eara/agent';
import type {
  ContactInbox,
  createEaraMailbox,
  DiscordClient,
  RecallClient,
  ResendClient,
  SignUpInvitations,
  SlackApi,
  TelegramClient,
} from '@eara/channels';
import type {
  AgentLog,
  AgentOperations,
  AssistantDirectory,
  AssistantStore,
  CalendarReader,
  Clock,
  ConnectionDirectory,
  EmailReplyChecker,
  Ids,
  JobKind,
  JobPayload,
  JobQueue,
  JobStore,
  MeetingInviteDirectory,
  MeetingInviteStore,
  MemberDirectory,
  OpenJob,
  OwedExports,
  RecapWriter,
  SlackDirectory,
  TeamStore,
  Telemetry,
} from '@eara/core';
import type { MemoryReader, MemoryWriter } from '@eara/memory';

/** A job, its payload parsed. */
export interface Job<K extends JobKind> extends OpenJob {
  payload: JobPayload<K>;
}

export interface JobHandler<K extends JobKind> {
  run(job: Job<K>, progress: JobProgress): Promise<void>;
  /** After the last try failed: let whoever waits for it know. */
  giveUp?(job: Job<K>): Promise<void>;
}

export interface JobProgress {
  /** How far the run got, and the workspace once known. A retry starts from it. */
  save(state: unknown, workspaceId: string | null): Promise<void>;
}

/** The kinds this worker can run: those whose service is set up. */
export type JobHandlers = { [K in JobKind]?: JobHandler<K> };

/** What running a job takes. */
export interface JobRunDeps {
  store: JobStore;
  handlers: JobHandlers;
  clock: Clock;
}

export type Mailbox = ReturnType<typeof createEaraMailbox>;

/** Everything the handlers are built from. Each takes only the part it uses. */
export interface HandlerDeps {
  write: MemoryWriter;
  read: MemoryReader;
  assistants: AssistantStore;
  directory: AssistantDirectory;
  members: MemberDirectory;
  connections: ConnectionDirectory;
  /** Does an email ask the assistant something? */
  emailCheck: EmailReplyChecker;
  /** Meeting invitations the assistant receives. */
  invites: MeetingInviteStore;
  inviters: MeetingInviteDirectory;
  /** The services handlers answer through: null until their settings are there. */
  telegram: TelegramClient | null;
  /** Eara's mail: the Resend client, its one address, and the contact address if there is one. */
  email: { client: ResendClient; address: string; contact: ContactInbox | null } | null;
  /** Lets invited people sign up. Null when sign-up is open, or Clerk isn't set up. */
  signUps: SignUpInvitations | null;
  /** Where the web app is, for the links and pictures in emails. */
  appUrl: string;
  recall: RecallClient | null;
  /** Whether Eara can be sent to meetings: Recall and the voice page are both set up. */
  joinsMeetings: boolean;
  /** Members' addresses and private chats, for what they are told after a meeting. */
  team: Pick<TeamStore, 'memberAddresses' | 'privateChat'>;
  /** Companies' Slacks: what Eara says there, and which company each is. */
  slack: { api: SlackApi; installs: SlackDirectory } | null;
  /** The Discord bot, and the secret members' link codes are signed with. */
  discord: { client: DiscordClient; linkSecret: string } | null;
  /** Who answers questions. */
  agent: Agent;
  /** Write the follow-up to a call. */
  followUps: FollowUpModels;
  /** Writes what each person gets after a meeting. */
  recapWriter: RecapWriter;
  /** What people had noted in meetings, and who they said was there. */
  operations: Pick<AgentOperations, 'aboutMeeting' | 'appliedIn' | 'get' | 'propose'>;
  /** Work one job hands to others. */
  jobs: JobQueue;
  /** Members' calendars for briefings. Null when Google isn't set up. */
  calendar: CalendarReader | null;
  /** The agent's runs: which message each reply went out as, for reactions to find. */
  agentLog: AgentLog;
  /** The exports people who left are still owed. */
  owedExports: OwedExports;
  /** Where reactions to replies go. Null when Langfuse isn't set up. */
  telemetry: Pick<Telemetry, 'recordFeedback'> | null;
  clock: Clock;
  ids: Ids;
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
  | 'emailCheck'
  | 'invites'
  | 'inviters'
  | 'joinsMeetings'
  | 'clock'
>;

/** What a chat channel's messages need: linking accounts and keeping what is said. */
export interface ChatDeps {
  write: Pick<MemoryWriter, 'linkChannel' | 'bufferMessage'>;
  connections: ConnectionDirectory;
}
