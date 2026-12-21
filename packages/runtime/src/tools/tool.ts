import type { z } from 'zod';

// What a tool is to the loop. `Context` is what every call gets (the asker's scope, a
// clock, a signal); `Output` is what a call found. Both are the agent's own.

/** An expected failure: it goes back to the model as a result it can recover from. */
export interface ToolError {
  code: string;
  message: string;
}

export type ToolOutcome<Output> = { ok: true; output: Output } | { ok: false; error: ToolError };

/** Whether an action may go ahead, and what it will do, in fixed words. */
export type ActionCheck = { ok: true; description: string } | { ok: false; error: ToolError };

export interface ToolBase<Input extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  /** What the model reads to decide when to use it. */
  readonly description: string;
  /** An object schema; every field described for the model. */
  readonly input: Input;
}

/** Looks something up. Runs freely, alongside the step's other reads. */
export interface ReadTool<Context, Output> extends ToolBase {
  readonly effect: 'read';
  /** Checks the input, then runs; bad input and expected failures come back as outcomes. */
  call(ctx: Context, input: unknown): Promise<ToolOutcome<Output>>;
}

/**
 * Changes something outside the agent. The loop gives each call a key, which the
 * provider gets, so a retry can't make the change twice.
 */
export interface ActionTool<Context, Output> extends ToolBase {
  readonly effect: 'action';
  /** 'ask': a person says yes first. */
  readonly approval: 'ask' | 'none';
  /** Parses and authorizes the input; what it will do, or why it can't. */
  check(ctx: Context, input: unknown): Promise<ActionCheck>;
  call(ctx: Context, input: unknown, key: string): Promise<ToolOutcome<Output>>;
}

/** Ends the run (an answer, no reply). The loop handles these itself. */
export interface TerminalTool extends ToolBase {
  readonly effect: 'terminal';
}
