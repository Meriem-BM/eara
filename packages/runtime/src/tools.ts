import { z } from 'zod';
import type { ToolFailure, ToolKit, ToolKitOptions, ToolOutcome } from './types/tools.ts';

// Makes tools from simple definitions. It checks their input, and turns expected errors into
// results the model can recover from. Any other error fails the run.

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
