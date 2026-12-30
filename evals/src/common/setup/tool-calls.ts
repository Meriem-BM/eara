import type { Tool, ToolContext } from '@eara/agent';
import type { TracedStep } from '@eara/core';

// A run that read a calendar or GitHub keeps no words, so its trace can't say what it did. The
// evals keep every call themselves, and put the words back before a run is graded.

type ToolOutcome = Awaited<ReturnType<Extract<Tool, { effect: 'read' }>['call']>>;

interface Call {
  tool: string;
  input: unknown;
  output: string;
}

/** How a trace marks a change that still waits for a yes. */
const PROPOSED = 'proposed';

/** The same tools, and a way to fill in the steps their calls left empty. */
export function recordCalls(tools: readonly Tool[]): {
  tools: Tool[];
  putBack(steps: readonly TracedStep[]): TracedStep[];
} {
  const calls: Call[] = [];
  const changes = new Set(
    tools.filter(({ effect }) => effect === 'action').map(({ name }) => name),
  );

  /** Keeps the call's place before it runs, because reads can end in another order. */
  async function keep(
    tool: string,
    input: unknown,
    run: () => Promise<ToolOutcome>,
  ): Promise<ToolOutcome> {
    const call: Call = { tool, input, output: '' };
    calls.push(call);
    const outcome = await run();
    if (outcome.ok) {
      const { receipts, data } = outcome.output;
      const parts = data === undefined ? [] : [JSON.stringify(data)];
      call.output = [...parts, ...receipts.map(({ text }) => text)].join('\n');
    } else {
      calls.splice(calls.indexOf(call), 1);
    }
    return outcome;
  }

  const kept = (tool: Tool): Tool => {
    if (tool.effect === 'terminal') return tool;
    if (tool.effect === 'read') {
      return {
        ...tool,
        call: (ctx: ToolContext, input: unknown) =>
          keep(tool.name, input, () => tool.call(ctx, input)),
      };
    }
    return {
      ...tool,
      call: (ctx, change, key) => keep(tool.name, change, () => tool.call(ctx, change, key)),
    };
  };

  return {
    tools: tools.map(kept),
    // From the last one back: a run that waited for a yes also has the steps of the turn before.
    putBack: (steps) => {
      const left = [...calls];
      const fill = (step: TracedStep): TracedStep => {
        if (step.kind !== 'tool' || step.input !== null || step.errorCode !== null) return step;
        const index = left.findLastIndex(({ tool }) => tool === step.tool);
        const call = left[index];
        if (call === undefined)
          return changes.has(step.tool) ? { ...step, output: PROPOSED } : step;
        if (!step.cached) left.splice(index, 1);
        return { ...step, input: call.input, output: call.output };
      };
      return steps.toReversed().map(fill).toReversed();
    },
  };
}
