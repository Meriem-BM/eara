import {
  type AgentSurface,
  type CalendarBooking,
  type CalendarReader,
  isEaraError,
  type Person,
  type Scope,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import {
  type ActionDefinition,
  createToolKit,
  type ReadDefinition,
  type ActionTool as RuntimeActionTool,
  type ReadTool as RuntimeReadTool,
  type TerminalTool as RuntimeTerminalTool,
  type ToolOutcome as RuntimeToolOutcome,
  type ToolBase,
} from '@eara/runtime';
import type { z } from 'zod';
import type { CitableItem } from './citable.ts';

// Eara's tools on the runtime's kit: what a call may use and what it finds, and the
// fields only Eara reads (where a tool is on offer).

/** What a tool may use: the asker's own scope and memory as they see it, nothing more. */
export interface ToolContext {
  scope: Scope;
  asker: Person;
  reader: MemoryReader;
  now: Date;
  /** Set when the question asks how things stood at a past date. */
  asOf?: Date;
  /** Something this run already returned, by the ref the model saw; undefined for any other ref. */
  resolve(ref: string): CitableItem | undefined;
  /** The asker's own calendar; null when calendars aren't set up. */
  calendar: CalendarReader | null;
  /** Booking on that calendar; null when calendars aren't set up. */
  booking: CalendarBooking | null;
  /** Aborts when the run is out of time: a call still running then comes back out_of_time. */
  signal: AbortSignal;
}

/**
 * What a tool found. The model reads `receipts` as items it may cite (each with a ref
 * the loop gives it), plus anything in `data` that isn't itself citable.
 */
export interface ToolOutput {
  receipts: readonly CitableItem[];
  data?: Readonly<Record<string, unknown>>;
}

export type ToolOutcome = RuntimeToolOutcome<ToolOutput>;

/** Where a tool is on offer. */
interface Offered {
  readonly surfaces: readonly AgentSurface[];
  /** Only when the conversation is the asker's alone (no one else listening). */
  readonly privateOnly?: true;
}

export interface ReadTool extends RuntimeReadTool<ToolContext, ToolOutput>, Offered {}
export interface ActionTool extends RuntimeActionTool<ToolContext, ToolOutput>, Offered {}
export interface TerminalTool extends RuntimeTerminalTool, Offered {}
export type Tool = ReadTool | ActionTool | TerminalTool;

const kit = createToolKit<ToolContext, ToolOutput>({
  // A ref it never saw, a record it can't see: the model's to fix.
  expected: (error) => (isEaraError(error) ? { code: error.code, message: error.message } : null),
});

const offered = ({ surfaces, privateOnly }: Offered): Offered => ({
  surfaces,
  ...(privateOnly === undefined ? {} : { privateOnly }),
});

export const defineReadTool = <Input extends z.ZodObject>(
  definition: ReadDefinition<ToolContext, ToolOutput, Input> & Offered,
): ReadTool => ({ ...kit.defineReadTool(definition), ...offered(definition) });

export const defineActionTool = <Input extends z.ZodObject>(
  definition: ActionDefinition<ToolContext, ToolOutput, Input> & Offered,
): ActionTool => ({ ...kit.defineActionTool(definition), ...offered(definition) });

export const defineTerminalTool = (definition: ToolBase & Offered): TerminalTool => ({
  ...kit.defineTerminalTool(definition),
  ...offered(definition),
});
