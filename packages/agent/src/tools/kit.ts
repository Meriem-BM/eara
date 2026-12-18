import {
  type AgentSurface,
  type CalendarReader,
  isEaraError,
  type Person,
  type Receipt,
  type Scope,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { z } from 'zod';

// What every tool is made of. A tool is one file: a name, what it's for, the input it
// takes, where it may be used, and what it does. The loop knows nothing about any
// tool in particular, so adding one never touches the loop.

/**
 * Something on the asker's own calendar, as the model read it. It may be cited like a
 * receipt, but it isn't memory: it is never saved, and never shown as a source.
 */
export interface CalendarItem {
  type: 'calendar';
  id: string;
  text: string;
}

/**
 * What a tool outside memory returned or did in this run (an issue, a booking), as the
 * model read it. An answer may rest on it, but it isn't memory: never shown as a source.
 */
export interface LiveItem {
  type: 'live';
  id: string;
  text: string;
}

/** What an answer may rest on. */
export type CitableItem = Receipt | CalendarItem | LiveItem;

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
}

/** The input of a tool that can look at a past day. */
export const PastDay = z.iso
  .date()
  .optional()
  .describe('How things stood on this past day (YYYY-MM-DD).');

/** When to look: the past day the model named (its end), else the one the question is about. */
export function pointInTime(ctx: ToolContext, day: string | undefined): { asOf?: Date } {
  if (day !== undefined) return { asOf: new Date(`${day}T23:59:59Z`) };
  return ctx.asOf === undefined ? {} : { asOf: ctx.asOf };
}

/**
 * What a tool found. The model reads `receipts` as items it may cite (each with a ref
 * the loop gives it), plus anything in `data` that isn't itself citable.
 */
export interface ToolOutput {
  receipts: readonly CitableItem[];
  data?: Readonly<Record<string, unknown>>;
}

/** An expected failure goes back to the model as a result it can recover from. */
export type ToolOutcome =
  | { ok: true; output: ToolOutput }
  | { ok: false; error: { code: string; message: string } };

interface ToolBase {
  readonly name: string;
  /** What the model reads to decide when to use it. */
  readonly description: string;
  /** An object schema; every field described for the model. */
  readonly input: z.ZodObject;
  readonly surfaces: readonly AgentSurface[];
  /** Only when the conversation is the asker's alone (no one else listening). */
  readonly privateOnly?: true;
}

/** Looks something up in the asker's scope. Runs freely, alongside the step's other reads. */
export interface ReadTool extends ToolBase {
  readonly effect: 'read';
  /** Checks the input, then runs; bad input and expected failures come back as outcomes. */
  call(ctx: ToolContext, input: unknown): Promise<ToolOutcome>;
}

/**
 * Changes something outside Eara (books a meeting, closes an issue). Runs like a read,
 * but only once the run has a plan.
 */
export interface ActionTool extends ToolBase {
  readonly effect: 'action';
  call(ctx: ToolContext, input: unknown): Promise<ToolOutcome>;
}

/** Ends the run (answer, no reply). The loop handles these itself. */
export interface TerminalTool extends ToolBase {
  readonly effect: 'terminal';
}

export type Tool = ReadTool | ActionTool | TerminalTool;

interface RunnableDefinition<I extends z.ZodObject> {
  name: string;
  description: string;
  input: I;
  surfaces: readonly AgentSurface[];
  privateOnly?: true;
  run(ctx: ToolContext, input: z.infer<I>): Promise<ToolOutput>;
}

export const defineReadTool = <I extends z.ZodObject>(
  definition: RunnableDefinition<I>,
): ReadTool => ({ ...runnable(definition), effect: 'read' });

export const defineActionTool = <I extends z.ZodObject>(
  definition: RunnableDefinition<I>,
): ActionTool => ({ ...runnable(definition), effect: 'action' });

function runnable<I extends z.ZodObject>(definition: RunnableDefinition<I>) {
  const { run, ...spec } = definition;
  return {
    ...spec,
    call: async (ctx: ToolContext, raw: unknown): Promise<ToolOutcome> => {
      const parsed = spec.input.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          error: { code: 'invalid_input', message: z.prettifyError(parsed.error) },
        };
      }
      try {
        return { ok: true, output: await run(ctx, parsed.data) };
      } catch (error) {
        // Expected failures (a ref it never saw, a record it can't see) are the model's
        // to fix; anything else is a real failure and fails the run.
        if (isEaraError(error))
          return { ok: false, error: { code: error.code, message: error.message } };
        throw error;
      }
    },
  };
}

export function defineTerminalTool(definition: Omit<TerminalTool, 'effect'>): TerminalTool {
  return { ...definition, effect: 'terminal' };
}
