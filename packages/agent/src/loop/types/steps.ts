import type {
  AgentOrigin,
  AssistantIdentity,
  ChatLine,
  ConversationPlace,
  Person,
  RecentTurn,
} from '@eara/core';
import type { CallCache, Spent } from '@eara/runtime';
import type { CitableItem } from '../../tools/types/citable.ts';
import type { Tool, ToolContext, ToolOutcome } from '../../tools/types/tool.ts';
import type { ActionDeps } from './actions.ts';
import type { Evidence } from './answer.ts';
import type { InstructionScreen, RunChecks } from './guardrails.ts';
import type { Trace } from './trace.ts';

export interface ToolRun extends ReadRun, Omit<ResultRun, 'screened'> {
  actions: ActionDeps;
  /** The longest result we show the model. */
  resultChars: number;
}

/** Where the conversation is, and how many people will read the reply. */
export interface Where {
  channel: AgentOrigin;
  place: ConversationPlace | null;
  /** Everyone the reply goes to, the asker included. */
  readers: number;
}

/** What was said before, with the ref to cite it by. Null when it can't be a source. */
export type Citable<T> = T & { ref: string | null };

export interface FirstMessage {
  assistant: AssistantIdentity;
  asker: Person;
  now: Date;
  asOf: Date | undefined;
  where: Where;
  recentMessages: readonly Citable<ChatLine>[];
  earlierTurns: readonly Citable<RecentTurn>[];
  channelRef: string | null;
  message: string;
}

/** Items the model may cite, each with its ref. */
export type Shown = readonly { ref: string; receipt: CitableItem; flagged?: boolean }[];

export interface ReadRun {
  ctx: ToolContext;
  spent: Spent;
  checks: RunChecks;
  cache: CallCache<ToolOutcome>;
  retry: RetryPolicy;
  screen: InstructionScreen;
  /** What the instruction check said about each item. */
  screened: Map<string, boolean>;
}

/** How failed reads are tried again. */
interface RetryPolicy {
  baseMs: number;
  random: () => number;
  /** The most retries in one run. */
  max: number;
  /** Never wait past this time, so there is enough left for the answer. */
  until: Date;
}

/** What the tool returned, or the unexpected error it threw. */
export type CallResult = { outcome: ToolOutcome } | { failure: unknown };

/** The parts of the run that a call's result updates. */
export interface ResultRun {
  trace: Trace;
  evidence: Evidence;
  /** Calls that read a calendar or GitHub. Their results are never saved. */
  unkeptCalls: Set<string>;
  checks: RunChecks;
  calendarReads: string[];
  /** What the instruction check said about each item. */
  screened?: ReadonlyMap<string, boolean>;
}

export interface CallTiming {
  startedAt: Date;
  latencyMs: number;
  cached: boolean;
  retries: number;
}

/** The tools for this request. */
export interface Toolset {
  tools: readonly Tool[];
  byName: ReadonlyMap<string, Tool>;
  finishing: readonly string[];
  /** The tools that change something. */
  actions: ReadonlySet<string>;
}
