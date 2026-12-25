import type {
  Answer,
  ChatContext,
  Connection,
  ConnectionDirectory,
  InboundMessage,
  MemberDirectory,
  Scope,
  SlackDirectory,
  SlackMessageJob,
} from '@eara/core';
import type { SlackApi } from './client.ts';

/** What the assistant needs in a Slack, passed in so this package never depends on memory. */
export interface SlackAssistantDeps {
  slack: SlackApi;
  installs: SlackDirectory;
  connections: ConnectionDirectory;
  /** Matches someone by their Slack email to the member who signs in with it. */
  members: MemberDirectory;
  link(
    scope: Scope,
    request: { channel: 'slack'; externalRef: string; shared: boolean },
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

/** A member's message Eara may answer, and what it takes to answer there. */
export interface Asked {
  message: SlackMessageJob;
  scope: Scope;
  token: string;
  botUserId: string;
  /** The name of someone the message mentions. */
  nameOf(userId: string): Promise<string>;
}
