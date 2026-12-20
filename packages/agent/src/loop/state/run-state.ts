import type { ChatMessage } from '@eara/core';
import type { Ledger } from '../answer/ledger.ts';
import type { MachineState } from '../machine.ts';
import type { Trace } from '../record/trace.ts';
import type { Spent } from './budget.ts';

/** Everything a run is, between two states: what is saved, and restored to resume it. */
export interface RunState {
  runId: string;
  startedAt: Date;
  machine: MachineState;
  messages: ChatMessage[];
  ledger: Ledger;
  trace: Trace;
  spent: Spent;
  /** Tool calls whose results came from a calendar: their output is never saved. */
  unkeptCalls: Set<string>;
}
