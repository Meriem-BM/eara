import type { Agent } from '@eara/agent';
import type { RecallClient, SlackSignIn, VoiceConfig } from '@eara/channels';
import type {
  AgentLog,
  AssistantStore,
  CalendarAccountStore,
  ChannelSetup,
  Clock,
  ConnectionDirectory,
  Ids,
  InviteStore,
  JobQueue,
  SlackInstallStore,
  TeamStore,
  ToolConnectionStore,
  WorkspaceDirectory,
} from '@eara/core';
import type { GithubSignIn, GoogleClient } from '@eara/integrations';
import type { MemoryReader, MemoryWriter } from '@eara/memory';
import type { ScopeDeps } from '../../middlewares/scope.ts';

/** What the app runs on. An outside service that isn't set up is null, and has no routes. */
export interface AppDeps extends HealthDeps {
  auth: ScopeDeps;
  write: MemoryWriter;
  read: MemoryReader;
  /** Answers questions. */
  agent: Agent;
  /** What each person asked, and what they were told. */
  agentLog: Pick<AgentLog, 'recentTurns'>;
  /** The hired assistant: who the agent speaks as, and GET/PUT /assistant. */
  assistants: AssistantStore;
  /** Telegram and the assistant's mail, when configured. */
  channels: ChannelDeps | null;
  /** Recall meetings and the voice worker, when configured. */
  meetings: MeetingDeps | null;
  /** Sign-up, the invite link, joining and the web interview. */
  onboarding: OnboardingDeps;
  /** Members' Google Calendars, when Google is configured. */
  calendar: CalendarDeps | null;
  /** Members' GitHub, when the GitHub App is configured. */
  github: GithubDeps | null;
  /** The company's Slack, when the Slack app is configured. */
  slack: SlackDeps | null;
  /** Which channels this server has the settings for. */
  offeredChannels: ChannelSetup;
}

export interface OnboardingDeps {
  directory: WorkspaceDirectory;
  invites: InviteStore;
  /** The dashboard's members and channels. */
  team: TeamStore;
  connections: ConnectionDirectory;
  jobs: JobQueue;
  clock: Clock;
  ids: Ids;
  /** Eara's one address. Null when email isn't set up. */
  emailAddress: string | null;
}

export interface HealthDeps {
  pingDatabase: () => Promise<void>;
}

export interface ChannelDeps {
  connections: ConnectionDirectory;
  /** Signs the codes that link a chat to a member. */
  linkSecret: string;
  clock: Clock;
  /** Where replies are queued, for the worker to send. */
  jobs: JobQueue;
  telegram: TelegramConfig | null;
  discord: DiscordConfig | null;
  /** The assistant's own address, received and sent through Resend. */
  resend: AssistantMailDeps | null;
}

export interface TelegramConfig {
  botUsername: string;
  /** The web app's Channels page. */
  channelsUrl: string;
  webhookSecret: string;
}

export interface DiscordConfig {
  applicationId: string;
}

export interface AssistantMailDeps {
  /** Resend's signing secret for this webhook ("whsec_…"). */
  webhookSecret: string;
}

export interface SlackDeps {
  installs: SlackInstallStore;
  signIn: SlackSignIn;
  /** Checks that a request to the events webhook came from Slack. */
  signingSecret: string;
  /** Signs the install's state, so Slack's redirect finishes only for who started it. */
  stateKey: Buffer;
  assistants: AssistantStore;
  /** Where the webhook queues messages, for the worker. */
  jobs: JobQueue;
  clock: Clock;
}

export interface CalendarDeps {
  accounts: CalendarAccountStore;
  google: GoogleClient;
  /** Signs the sign-in's state, so Google's redirect finishes only for who started it. */
  stateKey: Buffer;
  clock: Clock;
}

export interface GithubDeps {
  connections: ToolConnectionStore;
  signIn: GithubSignIn;
  /** Signs the sign-in's state, so GitHub's redirect finishes only for who started it. */
  stateKey: Buffer;
  /** Where members choose the repositories Eara may see. */
  repositoriesUrl: string;
  clock: Clock;
}

export interface MeetingDeps extends VoiceConfig {
  recall: RecallClient;
  webhookSecret: string;
  clock: Clock;
  /** Where finished meetings are queued, for the worker to ingest. */
  jobs: JobQueue;
  /** The bot joins under the assistant's name. */
  assistants: AssistantStore;
}
