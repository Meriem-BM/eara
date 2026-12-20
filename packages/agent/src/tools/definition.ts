import {
  type AgentSurface,
  type CalendarReader,
  isEaraError,
  type Person,
  type Scope,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { z } from 'zod';
import type { CitableItem } from './citable.ts';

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

/** An expected failure goes back to the model as a result it can recover from. */
export type ToolOutcome =
  | { ok: true; output: ToolOutput }
  | { ok: false; error: { code: string; message: string } };

interface ToolBase<Input extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  /** What the model reads to decide when to use it. */
  readonly description: string;
  /** An object schema; every field described for the model. */
  readonly input: Input;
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

interface RunnableDefinition<Input extends z.ZodObject> extends ToolBase<Input> {
  run(ctx: ToolContext, input: z.infer<Input>): Promise<ToolOutput>;
}

export const defineReadTool = <Input extends z.ZodObject>(
  definition: RunnableDefinition<Input>,
): ReadTool => ({ ...runnable(definition), effect: 'read' });

export const defineActionTool = <Input extends z.ZodObject>(
  definition: RunnableDefinition<Input>,
): ActionTool => ({ ...runnable(definition), effect: 'action' });

function runnable<Input extends z.ZodObject>(definition: RunnableDefinition<Input>) {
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
