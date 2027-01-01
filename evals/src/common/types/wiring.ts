import type { AgentDeps, Tool } from '@eara/agent';
import type {
  AgentOrigin,
  AgentReply,
  AgentRequest,
  AgentRunTrace,
  Answer,
  CalendarReader,
  GithubReader,
  RetrievedItem,
  Scope,
  VoiceAnswerer,
  WebSearch,
} from '@eara/core';
import type { MemoryReader, MemoryWriter } from '@eara/memory';
import type { CallLog } from '@eara/prompts';
import type { Score } from '@eara/telemetry';
import type { AgenticJudge } from '../../judges/types/agent.ts';
import type { Answerers } from '../../judges/types/answerers.ts';
import type { AuthorsJudges } from '../../judges/types/benchmark.ts';
import type { Judge } from '../../judges/types/memory.ts';
import type { AgentOutcome } from './agent-outcome.ts';
import type { Budget } from './budget.ts';

/** Story time: set to a moment, then it runs on, so steps still take the time they take. */
export interface EvalClock {
  now(): Date;
  set(date: Date): void;
}

/** A question as a member asks it. `asOf` when it is about a past day. */
export interface AskedQuestion {
  question: string;
  asOf?: Date;
}

export interface ModelVersions {
  extractor: string;
  resolver: string;
  embedder: string;
  agent: string;
}

export interface EvalWiring {
  write: MemoryWriter;
  read: MemoryReader;
  /** Asks a question in a chat, as a member would. */
  ask(scope: Scope, asked: AskedQuestion): Promise<Answer>;
  /** Adapter versions, saved with results and part of the ingest cache key. */
  versions: ModelVersions;
  judge: Judge;
  /** The public benchmarks' own. */
  authorsJudges: AuthorsJudges;
  /** What this run may cost. Reading and asking stop once it is spent. */
  budget: Budget;
  clock: EvalClock;
  adminUrl: string;
  /** What the agent's tools showed it since the last take: what its answer was drawn from. */
  takeShownItems(): RetrievedItem[];
  /** Model calls since the last take. */
  takeModelCalls(): CallLog[];
  /** How the last agent run went. Null when none has since the last take. */
  takeAgentRun(): AgentOutcome | null;
  /** The judges of agent runs: plan, task, channel, question. */
  agenticJudge: AgenticJudge;
  /** What a live meeting uses instead of the agent, once it has searched. */
  voiceAnswerer: VoiceAnswerer;
  answerers: Answerers;
  /** One agent run, with tools and a calendar of its own if given, and its whole trace. */
  runAgent(request: AgentRequest, extras?: AgentExtras): Promise<TracedReply>;
  /** An earlier turn in the run log, as if the agent had answered it then. */
  recordTurn(scope: Scope, turn: EarlierTurn): Promise<void>;
  /** Says yes, as whoever brought Eara, to every call that asked who is there. */
  confirmRooms(workspaceId: string): Promise<void>;
  /** Scores on runs' traces in Langfuse. Dropped when it isn't connected. */
  score(scores: readonly Score[]): void;
  close(): Promise<void>;
}

export interface AgentExtras {
  /** Added to the agent's own tools. */
  tools?: readonly Tool[];
  calendar?: CalendarReader;
  web?: WebSearch;
  github?: GithubReader;
  /** It may correct, forget and merge. Put the workspace back afterwards. */
  changesMemory?: boolean;
  /** The company settings and members it may manage. */
  data?: NonNullable<AgentDeps['data']>;
}

export interface TracedReply {
  reply: AgentReply;
  /** Null only when the run never reached its end. */
  trace: AgentRunTrace | null;
}

export interface EarlierTurn {
  question: string;
  answer: string | null;
  origin: AgentOrigin;
  channelRef: string | null;
  at: Date;
}
