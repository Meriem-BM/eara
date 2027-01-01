import { z } from 'zod';
import type { Scope } from '../../domain/conversation/people.ts';

// What the agent changes outside Eara, each change once: proposed, decided by the asker, then run
// by one caller. The provider gets the id as key, so a retry finds the change already made.

export const OperationStatus = z.enum([
  'proposed',
  'approved',
  'declined',
  'executing',
  'applied',
  'failed',
  'expired',
]);
export type OperationStatus = z.infer<typeof OperationStatus>;

export interface AgentOperation {
  id: string;
  runId: string;
  tool: string;
  input: unknown;
  /** Exactly what it does, in fixed words: what the asker said yes to. */
  description: string;
  status: OperationStatus;
  /** What the provider returned, once applied. */
  receipt: unknown;
  /** When the asker said yes or no. Null before. */
  decidedAt: Date | null;
  expiresAt: Date;
}

export interface OperationProposal {
  id: string;
  runId: string;
  tool: string;
  input: unknown;
  description: string;
  createdAt: Date;
  expiresAt: Date;
}

/** The asker's own operations, in their scope. */
export interface AgentOperations {
  propose(scope: Scope, proposal: OperationProposal): Promise<void>;
  get(scope: Scope, id: string): Promise<AgentOperation | null>;
  /** The run's latest operation, whatever it came to. Null when it proposed none. */
  latestOf(scope: Scope, runId: string): Promise<AgentOperation | null>;
  /** The asker's latest operation proposed in this conversation since then. Null for none. */
  latestIn(scope: Scope, channelRef: string, since: Date): Promise<AgentOperation | null>;
  /**
   * What the asker's runs did with these tools, oldest first, in every conversation whose ref
   * starts with `refPrefix`.
   */
  appliedIn(scope: Scope, refPrefix: string, tools: readonly string[]): Promise<AgentOperation[]>;
  /** What the asker was asked about that meeting with this tool, oldest first, answered or not. */
  aboutMeeting(scope: Scope, tool: string, botId: string): Promise<AgentOperation[]>;
  /**
   * This same change, when this run already made it, or tried and nobody knows if it went
   * through. Null when it did neither.
   */
  triedBefore(
    scope: Scope,
    change: Pick<OperationProposal, 'runId' | 'tool' | 'input'>,
  ): Promise<AgentOperation | null>;
  /** Proposed → approved or declined, only while proposed and not expired. Whether it moved. */
  decide(scope: Scope, id: string, decision: 'approved' | 'declined', now: Date): Promise<boolean>;
  /** Approved → executing. True only for the one caller that moved it: that one calls out. */
  begin(scope: Scope, id: string, now: Date): Promise<boolean>;
  settle(
    scope: Scope,
    id: string,
    result: { status: 'applied' | 'failed'; receipt: unknown },
    now: Date,
  ): Promise<void>;
}

/** An operation left executing, and whose it is. */
export interface StuckOperation {
  id: string;
  workspaceId: string;
  personId: string;
  tool: string;
}

/** Across every workspace, for the worker. */
export interface OperationReconcile {
  /** Operations left executing since before `before`: their outcome is unknown. */
  stuck(before: Date): Promise<StuckOperation[]>;
}
