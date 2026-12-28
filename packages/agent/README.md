# @eara/agent

Eara's agent: given a message, it decides what to look up, what to do and what to say. It runs with
the asker's permissions and nothing more.

It is built on `@eara/runtime` (the state machine, budgets and tool kit) and reads memory through
`@eara/memory`. It never touches the database or a model provider directly.

## Where to start

1. `src/loop/run.ts` drives a run from start to finish.
2. `src/loop/perform.ts` says what each state does, and `finish.ts` how a request ends.
3. `src/tools/registry.ts` lists everything it can do.

| Folder in `src/loop/` | What it answers |
|---|---|
| `setup/` | Is this a new request or an earlier one, and what may it use? |
| `steps/` | What did the model ask for, and what does it see back, even after a failure? |
| `actions/` | May it do this, and what happens once they answer? |
| `intent/` | Was that a yes, a no, or "try again"? |
| `evaluate/` | Is every part of the request answered? |
| `answer/` | Does each citation check out? |
| `guardrails/` | Is there a secret or an order in what came in, or something private in what goes out? Uses the tools in `@eara/guard` |
| `state/`, `tracing/` | What is saved to resume, and what is logged? |

## What it says in fixed words

The model writes the conversation. Code writes only what must be true: what a yes will do, and what
was or wasn't done. Those lines are in `src/wording/`, one file per language, picked by the company's
language, with English for any we don't have. To add one, copy `fr.ts` and list it in `wording.ts`.
Errors that only the model reads stay in English.

## Adding a tool

Put it in the file of its subject in `src/tools/`, then add it to `TOOLS` in `registry.ts`.

- `defineReadTool` runs freely.
- `defineActionTool` changes something. It must say who approves it, and its `prepare` returns either
  why it can't be done, or exactly what will be done. That `change` is kept until the yes, so what
  they approved is what happens. Follow `src/tools/calendar/booking.ts`.

An error the asker may see is an `AskerError`, with its words from `src/wording/`. Any other error is
written for the model, and the asker only hears that it didn't work.

Each surface's limits on steps, time and cost are in `src/limits.ts`.
