import type { Agent } from '@eara/agent';
import type {
  AssistantStore,
  ChannelName,
  Clock,
  ConnectionDirectory,
  Ids,
  InviteStore,
  JobQueue,
  TeamStore,
  WorkspaceDirectory,
} from '@eara/core';
import type { MemoryReader, MemoryWriter } from '@eara/memory';
import type { ScopeDeps } from '../../middlewares/scope.ts';
import type { ChannelDeps } from '../../routes/channels/links.ts';
import type { SlackDeps } from '../../routes/channels/slack.ts';
import type { HealthDeps } from '../../routes/health.ts';
import type { CalendarDeps } from '../../routes/meetings/calendar.ts';
import type { MeetingDeps } from '../../routes/meetings/join.ts';

/** What the app runs on. An outside service that isn't set up is null, and has no routes. */
export interface AppDeps extends HealthDeps {
  auth: ScopeDeps;
  write: MemoryWriter;
  read: MemoryReader;
  /** Answers questions when set; null keeps ask's fixed pipeline. */
  agent: Agent | null;
  /** The hired assistant: who the agent speaks as, and GET/PUT /assistant. */
  assistants: AssistantStore;
  /** Telegram and the assistant's mail, when configured; they need both sides of memory. */
  channels: ChannelDeps | null;
  /** Recall meetings and the voice worker, when configured. */
  meetings: MeetingDeps | null;
  /** Sign-up, the invite link, joining and the web interview. */
  onboarding: OnboardingDeps;
  /** Members' Google Calendars, when Google is configured. */
  calendar: CalendarDeps | null;
  /** The company's Slack, when the Slack app is configured. */
  slack: SlackDeps | null;
  /** Per channel, the settings this server still needs (names only). */
  missingSettings: Record<ChannelName, string[]>;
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
  /** Eara's one address; null when email isn't set up. */
  emailAddress: string | null;
}
