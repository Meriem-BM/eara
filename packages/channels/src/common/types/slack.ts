import type {
  Answer,
  ChatContext,
  Connection,
  ConnectionDirectory,
  InboundMessage,
  MemberDirectory,
  ReplyReactionJob,
  Scope,
  SlackDirectory,
  SlackInstall,
  SlackMessageJob,
} from '@eara/core';
import type { HttpOptions } from './http.ts';

export interface SlackSignInOptions extends HttpOptions {
  clientId: string;
  clientSecret: string;
  /** The web app's /slack/callback, as set on the Slack app. */
  redirectUrl: string;
}

/** Adding Eara to a Slack: the owner's consent screen, and what Slack gives back. */
export interface SlackSignIn {
  authUrl(state: string): string;
  exchange(code: string): Promise<SlackInstall>;
  /** Takes the bot's access back; a token Slack no longer knows counts as done. */
  revoke(botToken: string): Promise<void>;
}

export interface SlackUser {
  name: string;
  /** Null for a bot, or when Slack doesn't share it. */
  email: string | null;
  bot: boolean;
}

/** What Eara does in a Slack, with that Slack's bot token. */
export interface SlackApi {
  user(token: string, userId: string): Promise<SlackUser>;
  channelName(token: string, channel: string): Promise<string | null>;
  /** Everyone in the channel; null when there are more than `limit`. */
  members(token: string, channel: string, limit: number): Promise<string[] | null>;
  /** The message's ts, its id in the channel; null when Slack's reply didn't say. */
  post(
    token: string,
    message: { channel: string; text: string; threadTs?: string },
  ): Promise<string | null>;
  /** The direct message channel with this user. */
  openDm(token: string, userId: string): Promise<string>;
  /**
   * The latest messages before `before`, oldest first: the thread's replies when
   * `threadTs` is set, else the channel's own.
   */
  history(
    token: string,
    channel: string,
    query: { before: string; threadTs?: string; limit: number },
  ): Promise<SlackLine[]>;
}

/** A message as Slack lists it; `user` is null for a bot or app that isn't a person. */
export interface SlackLine {
  user: string | null;
  text: string;
  ts: string;
}

/** What a Slack request to our webhook is. */
export type SlackEvent =
  | { kind: 'challenge'; challenge: string }
  | { kind: 'message'; eventId: string; message: SlackMessageJob }
  | { kind: 'reaction'; eventId: string; reaction: ReplyReactionJob }
  | { kind: 'ignore' };

/** What the assistant needs in a Slack, passed in so this package never depends on memory. */
export interface SlackAssistantDeps {
  slack: SlackApi;
  installs: SlackDirectory;
  connections: ConnectionDirectory;
  /** Matches someone by their Slack email to the member who signs in with it. */
  members: MemberDirectory;
  link(
    scope: Scope,
    request: { channel: 'slack'; externalRef: string },
  ): Promise<{
    connectionId: string;
  }>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** Always answers (or says it doesn't know). */
  answer(scope: Scope, question: string, context: ChatContext): Promise<Answer>;
  /** A direct message: null when it was only a note. */
  reply(scope: Scope, message: string, context: ChatContext): Promise<Answer | null>;
  /** The reply went out as `ref` (null when the channel didn't say): its run can learn it. */
  sent(scope: Scope, answer: Answer, ref: string | null): Promise<void>;
}

export interface SlackProgress {
  remembered: boolean;
}

export type SlackOutcome = 'unknown_slack' | 'ignored' | 'not_member' | 'remembered' | 'answered';
