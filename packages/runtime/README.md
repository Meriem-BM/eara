# @eara/runtime

The parts of an LLM agent loop that aren't the agent. Every agent that calls tools runs the
same loop: ask the model, run the calls it made, decide whether to go on, finish within a
budget. What differs is how it finishes, what its tools see, and what it remembers. This
package is the loop's parts; the agent supplies those differences, as type parameters and
rules.

It's pure: no I/O, and the only dependency is `zod` (tool inputs are schemas). What it needs
from outside comes in as ports: a `ChatModel` to call, a `Clock`, `Ids`.

| Module | What it gives you |
|---|---|
| `model/` | Messages, tool calls, and the `ChatModel` port a model adapter implements |
| `machine/` | The run's states and the one pure function that moves between them |
| `budget/` | Limits (steps, tool calls, tokens, cost, time) and the check before each step |
| `time/` | A deadline that keeps the end for the finishing step; backoff, and waits a signal cuts short |
| `context/` | Fitting the conversation to a token budget: older results shrink to their brief first |
| `calls/` | A cache, so the same read in one run isn't run twice |
| `progress/` | Whether the run is getting anywhere, or stalled |
| `tools/` | A tool kit: inputs parsed, expected failures turned into outcomes the model recovers from |

## The machine

A run is `intake → step → act → evaluate → step … → finish → completed`, or `waiting` for a
person, or `failed`. A driver performs each state (calls the model, runs the tools) and
feeds what happened back as an event; `next(state, event)` says where it goes. Keeping the
decisions pure means every rule is a one-line test, and a saved state can be resumed.

The agent says how a run may finish and which finishes wait for a person:

```ts
import { createMachine } from '@eara/runtime';

type Finish = { kind: 'done'; text: string } | { kind: 'gave_up' } | { kind: 'ask'; question: string };

const { next } = createMachine<Finish, 'ok', 'question'>({
  outOfBudget: { kind: 'gave_up' },
  unavailable: () => ({ kind: 'gave_up' }),
  waitOf: (finish) =>
    finish.kind === 'ask' ? { reason: 'question', resumeAt: { phase: 'step', finishOnly: false } } : null,
});
```

The budget decides first: on the last step the model may only finish, and when the budget is
spent the run ends with `outOfBudget`, never cut off mid-way.

## Tools

```ts
import { createToolKit } from '@eara/runtime';
import { z } from 'zod';

const kit = createToolKit<{ userId: string }, string>({
  // Failures the model can recover from; anything else fails the run.
  expected: (error) => (error instanceof NotFound ? { code: 'not_found', message: error.message } : null),
});

const lookUp = kit.defineReadTool({
  name: 'look_up',
  description: 'Looks a word up.',
  input: z.object({ word: z.string().min(1) }),
  run: async (ctx, { word }) => dictionary.find(ctx.userId, word),
});
```

Reads run freely. Actions (`defineActionTool`) change something outside. Each must say who may
do it (`authorize`), what exactly it will do (`describe`) and whether a person says yes first
(`approval: 'ask'` or `'none'`): there are no defaults, so leaving one out doesn't compile. Each
call gets a key, so a retry can't make the change twice.

## Built on it

Eara's agent (`packages/agent`) is a full driver on this runtime. It adds citations checked
against what the tools returned, approvals, saved runs that resume where they stopped, and
traces. Read `loop/machine.ts` for its rules and `loop/run.ts` for the driver.
