import type { StopReason } from '@eara/runtime';

// How a run was planned, how it went and how it ended.

/** How a run ended: `abstain` is an answer that stated nothing found. */
export type RunFinish =
  | 'answer'
  | 'abstain'
  | 'reply'
  | 'introduce'
  /** It gave the asker the follow-up to a call. */
  | 'follow_up'
  | 'out_of_budget'
  /** It asked what they meant, and waits for the answer. */
  | 'clarify'
  /** It proposed a change, and waits for the asker's yes. */
  | 'approve'
  /** The asker said no to the change it proposed. */
  | 'declined'
  /** It couldn't go on, and told the asker to try again. */
  | 'escalate'
  | 'failed';

/** What the model said it would do, in its first step. */
export interface AgentPlan {
  goal: string;
  /** The finishing tool it expects to end with. */
  finish: 'answer' | 'reply' | 'introduce';
  /** The lookups it expects to make, in order. */
  steps: readonly { tool: string; why: string }[];
}

/** How a run went, decided in code from its steps: no words, so they're kept everywhere. */
export interface RunMetrics {
  planned: boolean;
  /** Plans after the first. */
  replans: number;
  /** Share of the planned lookups it made. Null without a plan or with none planned. */
  planAdherence: number | null;
  /** Lookups of a tool the plan didn't name. */
  unplannedLookups: number;
  /** It ended the way it planned (an abstention is an `answer`). Null without a plan. */
  finishedAsPlanned: boolean | null;
  modelSteps: number;
  lookups: number;
  /** Lookups that worked and found nothing. */
  emptyLookups: number;
  /** The same tool with the same input, again. */
  repeatedLookups: number;
  /** Calls the loop refused: an unknown tool, bad input, not offered, too many in a step. */
  refusedCalls: number;
  /** Calls a tool turned down (a ref it never returned, a record out of reach). */
  toolErrors: number;
  lookupMs: number;
  /** Citations the model gave that didn't check out against what this run read. */
  citationsDropped: number;
  /** Parts of the request the first plan named. */
  parts: number;
  /** Parts the final answer said it couldn't do. */
  partsBlocked: number;
  /** Answers sent back to be fixed. */
  repairs: number;
  /** Times it was told it had stopped finding anything new. */
  stalls: number;
  /** Lookups served from the run's cache, not run again. */
  cachedLookups: number;
  /** Reads tried again after a passing outage. */
  retries: number;
  /** It stopped and told the asker to try again. */
  escalated: boolean;
  /** It asked the asker what they meant. */
  clarified: boolean;
  /** It put a change to the asker, and waited for their yes. */
  approvalAsked: boolean;
  /** Changes it made outside Eara (a meeting booked). */
  actionsApplied: number;
  /** The most the model read at one step, estimated in tokens. */
  peakContextTokens: number;
  /** Tool results shortened to fit, over every step. */
  shortenedResults: number;
  /** Secrets taken out of what came in: the asker's messages and what tools returned. */
  secretsRemoved: number;
  /** Items that read like an instruction to the assistant. */
  inputsFlagged: number;
  /** Items the instruction check couldn't read: down, or no time left. */
  inputsUnchecked: number;
  /** The first limit that left it only finishing. Null when it ended by itself. */
  stoppedBy: StopReason | null;
  /** The last check changed the reply before it went out. */
  outputChanged: boolean;
}
