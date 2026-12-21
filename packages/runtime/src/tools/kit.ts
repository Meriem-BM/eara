import { z } from 'zod';
import type {
  ActionTool,
  ReadTool,
  TerminalTool,
  ToolBase,
  ToolError,
  ToolOutcome,
} from './tool.ts';

// Tools from plain definitions: the input parsed before `run` sees it, and expected
// failures turned into outcomes the model can recover from. Anything else is thrown: a
// real failure fails the run, it isn't the model's to fix.

export interface ReadDefinition<Context, Output, Input extends z.ZodObject>
  extends ToolBase<Input> {
  run(ctx: Context, input: z.infer<Input>): Promise<Output>;
}

export interface ActionDefinition<Context, Output, Input extends z.ZodObject>
  extends ToolBase<Input> {
  /** 'ask' when a person must say yes first; 'none' by default. */
  approval?: 'ask' | 'none';
  /** Null when it may go ahead; otherwise why not, told to the model. */
  authorize?(ctx: Context, input: z.infer<Input>): Promise<string | null>;
  /** Exactly what it will do, in fixed words: what a person says yes to. */
  describe?(ctx: Context, input: z.infer<Input>): Promise<string>;
  run(ctx: Context, input: z.infer<Input>, key: string): Promise<Output>;
}

export interface ToolKitOptions {
  /** An error a tool throws that the model can recover from (not found, not allowed); null for any other. */
  expected(error: unknown): ToolError | null;
}

export interface ToolKit<Context, Output> {
  defineReadTool<Input extends z.ZodObject>(
    definition: ReadDefinition<Context, Output, Input>,
  ): ReadTool<Context, Output>;
  defineActionTool<Input extends z.ZodObject>(
    definition: ActionDefinition<Context, Output, Input>,
  ): ActionTool<Context, Output>;
  defineTerminalTool(definition: ToolBase): TerminalTool;
}

const invalid = (error: z.ZodError): { ok: false; error: ToolError } => ({
  ok: false,
  error: { code: 'invalid_input', message: z.prettifyError(error) },
});

export function createToolKit<Context, Output>(options: ToolKitOptions): ToolKit<Context, Output> {
  async function attempt(run: () => Promise<Output>): Promise<ToolOutcome<Output>> {
    try {
      return { ok: true, output: await run() };
    } catch (error) {
      const expected = options.expected(error);
      if (expected === null) throw error;
      return { ok: false, error: expected };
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
    defineActionTool: ({ name, description, input, approval, authorize, describe, run }) => ({
      name,
      description,
      input,
      effect: 'action',
      approval: approval ?? 'none',
      check: async (ctx, raw) => {
        const parsed = input.safeParse(raw);
        if (!parsed.success) return invalid(parsed.error);
        const refusal = authorize === undefined ? null : await authorize(ctx, parsed.data);
        if (refusal !== null)
          return { ok: false, error: { code: 'not_authorized', message: refusal } };
        const said = describe === undefined ? `Run ${name}.` : await describe(ctx, parsed.data);
        return { ok: true, description: said };
      },
      call: async (ctx, raw, key) => {
        const parsed = input.safeParse(raw);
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
