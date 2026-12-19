import type { AgentOrigin, AgentSurface } from '../../contracts/agent.ts';
import type { Citation } from '../../contracts/ask.ts';
import type { Scope } from '../../domain/conversation/people.ts';

// The agent's own log: each run and each step in it, readable by the asker only.

export type AgentRunStatus = 'running' | 'answered' | 'abstained' | 'no_reply' | 'failed';

export interface AgentRunStart {
  id: string;
  surface: AgentSurface;
  origin: AgentOrigin;
  channelRef: string | null;
  question: string;
  model: string;
  createdAt: Date;
}

export interface AgentRunEnd {
  status: Exclude<AgentRunStatus, 'running'>;
  answer: string | null;
  citations: readonly Citation[];
  steps: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  latencyMs: number;
  finishedAt: Date;
}

/** One model call or one tool call. What a tool returned is kept as ids only. */
export interface AgentStepLog {
  index: number;
  kind: 'model' | 'tool';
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
  addSteps(scope: Scope, runId: string, steps: readonly AgentStepLog[]): Promise<void>;
  /**
   * The asker's answered runs on every channel since `since`, newest first. In a room,
   * only those everyone listening now could already read.
   */
  recentTurns(scope: Scope, query: RecentTurnsQuery): Promise<RecentTurn[]>;
  /** The message the run's reply went out as, so a reaction to it can find the run. */
  recordReply(scope: Scope, runId: string, replyRef: string): Promise<void>;
  /** The asker's run whose reply went out as that message; null for anyone else's. */
  runForReply(scope: Scope, replyRef: string): Promise<string | null>;
}
