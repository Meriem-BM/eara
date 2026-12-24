import { z } from 'zod';

// Makes tools from simple definitions. It checks their input, and turns errors we expect into
// results the model can recover from. Any other error is thrown and fails the run.
//
// `Context` is what every tool gets, and `Output` is what it returns. The agent chooses both.

export interface ToolBase<Input extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  /** Tells the model when to use it. */
  readonly description: string;
  readonly input: Input;
}

/** Looks something up. Several can run at the same time. */
export interface ReadTool<Context, Output> extends ToolBase {
  readonly effect: 'read';
  call(ctx: Context, input: unknown): Promise<ToolOutcome<Output>>;
}

/** Changes something outside the agent. */
export interface ActionTool<Context, Output> extends ToolBase {
  readonly effect: 'action';
  /** With 'ask', a person has to say yes first. */
  readonly approval: 'ask' | 'none';
  /** Says exactly what it would do, or why it can't. Changes nothing. */
  check(ctx: Context, input: unknown): Promise<ActionCheck>;
  /**
   * Makes a change that `check` returned. The key goes to the outside service, so a retry
   * can't make the change twice.
   */
  call(ctx: Context, change: unknown, key: string): Promise<ToolOutcome<Output>>;
}

/** Ends the run. The loop handles these itself. */
export interface TerminalTool extends ToolBase {
  readonly effect: 'terminal';
}

export type ToolOutcome<Output> = { ok: true; output: Output } | ToolFailure;

/** The description is in fixed words, and `change` is exactly what it describes. */
export type ActionCheck = { ok: true; description: string; change: unknown } | ToolFailure;

/** A failure we expected. The model reads it and can try something else. */
export interface ToolFailure {
  ok: false;
  error: ToolError;
}

export interface ToolError {
  code: string;
  message: string;
  /** The message is written for the person, so we can send it to them as it is. */
  forPerson?: true;
}

export interface ReadDefinition<Context, Output, Input extends z.ZodObject>
  extends ToolBase<Input> {
  run(ctx: Context, input: z.infer<Input>): Promise<Output>;
}

/** Nothing here has a default, so every action has to say who approves it and what it does. */
export interface ActionDefinition<
  Context,
  Output,
  Input extends z.ZodObject,
  Change extends z.ZodObject,
> extends ToolBase<Input> {
  /**
   * What we keep until the yes, and then do. It holds an exact address and not a name, for
   * example, because the name may mean someone else by then.
   */
  readonly change: Change;
  /** With 'ask', a person has to say yes first. */
  readonly approval: 'ask' | 'none';
  /** Decides whether it can be done, and exactly what will be done. Changes nothing. */
  prepare(ctx: Context, input: z.infer<Input>): Promise<Prepared<z.infer<Change>>>;
  run(ctx: Context, change: z.infer<Change>, key: string): Promise<Output>;
}

export type Prepared<Change> =
  /** Why it can't be done, for the model. */
  | { refusal: string }
  /** What the person says yes to, in fixed words, and the change itself. */
  | { description: string; change: Change };

export interface ToolKitOptions {
  /** Turns an error the model can recover from into a result. Returns null for any other. */
  expected(error: unknown): ToolError | null;
}

export interface ToolKit<Context, Output> {
  defineReadTool<Input extends z.ZodObject>(
    definition: ReadDefinition<Context, Output, Input>,
  ): ReadTool<Context, Output>;
  defineActionTool<Input extends z.ZodObject, Change extends z.ZodObject>(
    definition: ActionDefinition<Context, Output, Input, Change>,
  ): ActionTool<Context, Output>;
  defineTerminalTool(definition: ToolBase): TerminalTool;
}

export function createToolKit<Context, Output>({
  expected,
}: ToolKitOptions): ToolKit<Context, Output> {
  async function attempt<Result>(run: () => Promise<Result>): Promise<ToolOutcome<Result>> {
    try {
      return { ok: true, output: await run() };
    } catch (thrown) {
      const error = expected(thrown);
      if (error === null) throw thrown;
      return { ok: false, error };
    }
  }

  return {
    defineReadTool: ({ name, description, input, run }) => ({
      name,
      description,
      input,
      effect: 'read',
      call: async (ctx, raw) => {
        const parsed = input.safeParse(raw);
        return parsed.success ? attempt(() => run(ctx, parsed.data)) : invalid(parsed.error);
      },
    }),

    defineActionTool: ({ name, description, input, change, approval, prepare, run }) => ({
      name,
      description,
      input,
      effect: 'action',
      approval,
      check: async (ctx, raw) => {
        const parsed = input.safeParse(raw);
        if (!parsed.success) return invalid(parsed.error);
        const prepared = await attempt(() => prepare(ctx, parsed.data));
        if (!prepared.ok) return prepared;
        const { output } = prepared;
        return 'refusal' in output
          ? { ok: false, error: { code: 'not_authorized', message: output.refusal } }
          : { ok: true, ...output };
      },
      call: async (ctx, raw, key) => {
        const parsed = change.safeParse(raw);
        return parsed.success ? attempt(() => run(ctx, parsed.data, key)) : invalid(parsed.error);
      },
    }),

    defineTerminalTool: ({ name, description, input }) => ({
      name,
      description,
      input,
      effect: 'terminal',
    }),
  };
}

const invalid = (error: z.ZodError): ToolFailure => ({
  ok: false,
  error: { code: 'invalid_input', message: z.prettifyError(error) },
});
