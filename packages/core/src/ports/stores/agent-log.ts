import { z } from 'zod';
import type { AgentOrigin, AgentOutcome, AgentSurface } from '../../contracts/agent.ts';
import type { Citation } from '../../contracts/ask.ts';
import type { Scope } from '../../domain/conversation/people.ts';

// The agent's own log: each run and each step in it, readable by the asker only.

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
  answer: string;
  origin: AgentOrigin;
  channelRef: string | null;
  at: Date;
}

export interface RecentTurnsQuery {
  since: Date;
  limit: number;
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
  /** Everything the asker asked, answered or not, oldest first: for their export. */
  allTurns(scope: Scope): Promise<{ question: string; answer: string | null; at: Date }[]>;
  /** The message the run's reply went out as, so a reaction to it can find the run. */
  recordReply(scope: Scope, runId: string, replyRef: string): Promise<void>;
  /** The asker's run whose reply went out as that message. Null for anyone else's. */
  runForReply(scope: Scope, replyRef: string): Promise<string | null>;
}

/**
 * A paused or crashed run's saved state holds what it read, so it doesn't outlive its
 * expiry. Across every workspace: the worker runs it on a schedule.
 */
export interface AgentRunExpiry {
  /** Ends every run whose saved state expired before `now`, and clears that state. How many. */
  expireBefore(now: Date): Promise<number>;
}

/** Questions asked, by the asker, their company and everyone. A day starts at midnight UTC. */
export interface QuestionCounts {
  /** The asker's, in the last minute. */
  lastMinute: number;
  /** The asker's. */
  today: number;
  companyToday: number;
  everyoneToday: number;
}

export interface QuestionCounter {
  count(scope: Scope, now: Date): Promise<QuestionCounts>;
}
