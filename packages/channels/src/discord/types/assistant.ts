import type {
  Answer,
  ChatContext,
  Clock,
  Connection,
  ConnectionDirectory,
  InboundMessage,
  Scope,
} from '@eara/core';
import type { InterviewStore } from '../../onboarding/types/store.ts';
import type { DiscordClient } from './client.ts';

/** What the assistant needs in Discord, passed in so this package never depends on memory. */
export interface DiscordAssistantDeps {
  discord: DiscordClient;
  linkSecret: string;
  clock: Clock;
  connections: ConnectionDirectory;
  link(
    scope: Scope,
    request: {
      channel: 'discord';
      externalRef: string;
      shared: boolean;
      identity: { kind: 'discord'; value: string };
    },
  ): Promise<unknown>;
  /** Who the assistant is and what it knows so far, for its greeting. */
  interview: Pick<InterviewStore, 'load'>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** Always answers (or says it doesn't know). */
  answer(scope: Scope, question: string, context: ChatContext): Promise<Answer>;
  /** The reply went out as `ref` (null when the channel didn't say): its run can learn it. */
  sent(scope: Scope, answer: Answer, ref: string | null): Promise<void>;
}

export type DiscordOutcome =
  'linked' | 'bad_code' | 'not_linked' | 'ignored' | 'remembered' | 'answered';
