import type { AgentRequest, AssistantIdentity } from '@eara/core';
import type { CallCache, Deadline, Limits } from '@eara/runtime';
import type { ToolContext, ToolOutcome } from '../tools/definition.ts';
import type { CheckedReply } from './answer/citations.ts';
import type { AgentDeps } from './deps.ts';
import type { MachineEvent } from './machine.ts';
import type { RunState } from './state/types.ts';
import type { Toolset } from './steps/step.ts';

/** Everything we need while working on one request. */
export interface Run {
  deps: AgentDeps;
  request: AgentRequest;
  assistant: AssistantIdentity;
  limits: Limits;
  deadline: Deadline;
  ctx: ToolContext;
  toolset: Toolset;
  state: RunState;
  /** Results of this request's reads, so none runs twice. Not saved. */
  cache: CallCache<ToolOutcome>;
  /** What the instruction check said about each item. Not saved. */
  screened: Map<string, boolean>;
  /**
   * Whether to save the run's state. We only save when the request can be retried, and we stop
   * after a calendar was read or when the run ended elsewhere.
   */
  saving: boolean;
  /** True when this continues an earlier run. */
  resumed: boolean;
}

/** What a state's work led to, with the reply when there is one. */
export type Performed = { event: MachineEvent; reply?: CheckedReply | null };
