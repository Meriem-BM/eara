import { z } from 'zod';
import type { AgentOrigin, AgentOutcome, AgentSurface } from '../../contracts/agent.ts';
import type { Citation } from '../../contracts/ask.ts';
import type { Scope } from '../../domain/conversation/people.ts';

// The agent's own log: each run and each step in it. Only the asker can read it.

/** Where a run is: going, paused for the asker, ended, or ended by its expiry. */
export const AgentRunStatus = z.enum([
  'running',
  'waiting_for_input',
  'waiting_for_approval',
  'completed',
  'failed',
  'expired',
]);
export type AgentRunStatus = z.infer<typeof AgentRunStatus>;

export interface AgentRunStart {
  id: string;
  surface: AgentSurface;
  origin: AgentOrigin;
  channelRef: string | null;
  question: string;
  model: string;
  createdAt: Date;
  /** The caller's key for a request it may send again. Null when it won't. */
  requestKey: string | null;
}

/** A completed run drops its saved state. A failed one keeps it, so a retry can resume it. */
export interface AgentRunEnd {
  /** Waiting: it ended this request, and keeps its state for the person's reply. */
  status: 'completed' | 'failed' | 'waiting_for_input' | 'waiting_for_approval';
  /** Null exactly when the run failed. */
  outcome: AgentOutcome | null;
  answer: string | null;
  citations: readonly Citation[];
  steps: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  latencyMs: number;
  finishedAt: Date;
}

/** Where a run had got to: opaque here, the agent's to read. It expires. */
export interface AgentCheckpoint {
  state: unknown;
  version: number;
  expiresAt: Date;
}

/** A run found by its request key, as far as it got. */
export interface SavedRun {
  id: string;
  status: AgentRunStatus;
  outcome: AgentOutcome | null;
  answer: string | null;
  citations: Citation[];
  /** Null once the run completed or expired. */
  checkpoint: AgentCheckpoint | null;
}

/**
 * One model call, one tool call, or a move from one state to the next. What a tool
 * returned is kept as ids only.
 */
export interface AgentStepLog {
  index: number;
  kind: 'model' | 'tool' | 'state';
  tool: string | null;
  input: unknown;
  receiptIds: readonly string[];
  errorCode: string | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

/** An earlier question from the asker and its answer, on any channel: context for a follow-up. */
export interface RecentTurn {
  question: string;
  /** Null when it read a calendar or GitHub, because then we don't keep what we said. */
  answer: string | null;
  origin: AgentOrigin;
  channelRef: string | null;
  at: Date;
}

export interface RecentTurnsQuery {
  since: Date;
  limit: number;
  /** Leaves out the turns whose answer we didn't keep. */
  withAnswer?: boolean;
}

/** An answer made with this tool from this item. */
export interface AnswerUsingQuery {
  tool: string;
  itemId: string;
  since: Date;
}

/** Each call runs in its own transaction, in the asker's scope. */
export interface AgentLog {
  startRun(scope: Scope, run: AgentRunStart): Promise<void>;
  finishRun(scope: Scope, runId: string, end: AgentRunEnd): Promise<void>;
  /** A paused run settled by the asker's answer alone (no state to go on): completed. */
  settlePaused(
    scope: Scope,
    runId: string,
    end: { outcome: AgentOutcome; finishedAt: Date },
  ): Promise<void>;
  addSteps(scope: Scope, runId: string, steps: readonly AgentStepLog[]): Promise<void>;
  /**
   * Where the run has got to. It is running again, if it had failed. False, and nothing
   * saved, once the run completed or expired (its thread deleted while it went on).
   */
  saveCheckpoint(scope: Scope, runId: string, checkpoint: AgentCheckpoint): Promise<boolean>;
  /** A paused run goes on with another request, so sending that one again finds this run. */
  continueWith(scope: Scope, runId: string, requestKey: string): Promise<void>;
  /** Forgets where the run had got to: it can no longer be resumed. */
  dropCheckpoint(scope: Scope, runId: string): Promise<void>;
  /**
   * The asker's latest run in this conversation, when it waits for their reply: started
   * since `since`, heard by the same people, and nothing asked here after it.
   */
  findPaused(
    scope: Scope,
    channelRef: string,
    since: Date,
  ): Promise<(SavedRun & { question: string }) | null>;
  /** The asker's newest run with this key, heard by exactly the same people. Null when none. */
  findRun(scope: Scope, requestKey: string): Promise<SavedRun | null>;
  /**
   * The asker's answered runs on every channel since `since`, newest first. In a room,
   * only those everyone listening now could already read.
   */
  recentTurns(scope: Scope, query: RecentTurnsQuery): Promise<RecentTurn[]>;
  /** Whether nothing was asked in that run's conversation after it, answered or not. */
  isLatest(scope: Scope, runId: string): Promise<boolean>;
  /**
   * The asker's newest private answer that this tool made from this item. Null when there is none,
   * or when it was forgotten.
   */
  lastAnswerUsing(scope: Scope, query: AnswerUsingQuery): Promise<string | null>;
  /** Everything the asker asked, answered or not, oldest first: for their export. */
  allTurns(scope: Scope): Promise<{ question: string; answer: string | null; at: Date }[]>;
  /** The message the run's reply went out as, so a reaction to it can find the run. */
  recordReply(scope: Scope, runId: string, replyRef: string): Promise<void>;
  /**
   * Keeps what the asker thought of the reply that went out as that message, and says which run
   * it was. Null for a reply to anyone else. A changed mind replaces the first.
   */
  rateReply(scope: Scope, replyRef: string, helpful: boolean): Promise<string | null>;
}
