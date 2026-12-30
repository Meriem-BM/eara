import type { AgentLog, AgentOperations, Clock, ConfirmationReader, Ids } from '@eara/core';

export interface DecisionDeps {
  operations: AgentOperations;
  clock: Clock;
}

export interface ActionDeps {
  operations: AgentOperations;
  ids: Ids;
  clock: Clock;
  runId: string;
  /** False when the asker's answer would arrive in a different chat. */
  canAsk: boolean;
  /** Called before a change nobody is asked about. False when the asker stopped the run. */
  mayStart(): boolean;
}

/** A change waiting for the asker's yes. It ends the current request. */
export interface Proposal {
  operationId: string;
  callId: string;
  description: string;
}

export interface GateOptions {
  /** Only the first change of a step is allowed. */
  first: boolean;
  /**
   * True when something in the run looked like a hidden order, or couldn't be checked. We then
   * ask first, even if the tool normally doesn't.
   */
  cautious: boolean;
}

export interface SettleDeps extends DecisionDeps {
  log: AgentLog;
  replies?: ConfirmationReader;
}

/** What to reply, and how the run ended. */
export interface Settled {
  answer: string;
  outcome: 'answered' | 'declined';
}
