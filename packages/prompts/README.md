# @eara/prompts

Prompts as typed functions, on the [Vercel AI SDK](https://ai-sdk.dev). Define a prompt once,
with its versioned text and the schema it must answer with; bind it to a model; call it like
a function and get back output you can trust, or an error that says why not.

The AI SDK already calls models and checks output against a schema. This adds what a product
needs around every call:

- **Output checked twice**: by the SDK, then again here. A reply that doesn't fit is a typed
  error (`output_invalid`), never half-parsed data.
- **Retries that know what's worth retrying**: timeouts and errors the SDK marks retryable,
  at most twice, with backoff, each attempt with a fresh timeout. A bad request fails at once.
- **No prompts in errors**: the SDK's errors keep the request body, which holds your prompt
  and your user's text. They are replaced by a plain message and the HTTP status.
- **A version on everything it produces**: `extract@v1-3fa9c2/openai:<model>`, the prompt's
  name and version, a hash of its text, and the model. Edit the prompt and the hash changes, so
  any saved output can be traced to the exact wording that made it.
- **Each call's cost and time, never its content**: tokens (cached ones too), latency and cost
  from your price table, to a logger you give it. A call whose output is refused still counts.

```ts
import { createPrompts, loadPrompt } from '@eara/prompts';
import { z } from 'zod';

// Once, where the app is put together.
const prompts = createPrompts({
  log: (call) => console.log(JSON.stringify(call)),
  prices: { 'openai:gpt-x': { inputPerMillion: 2, outputPerMillion: 8 } },
});

const Summary = z.object({ summary: z.string(), actionItems: z.array(z.string()) });

const summarize = prompts
  .define({
    name: 'summarize',
    version: 1,
    text: await loadPrompt('./prompts', 'summarize', 1), // ./prompts/summarize/v1.md
    output: Summary,
  })
  .on({ model, modelRef: 'openai:gpt-x', timeoutMs: 30_000 });

summarize.version; // 'summarize@v1-3fa9c2/openai:gpt-x': save it with the result
// Untrusted text goes in as data its tag can't escape: asData from @eara/guard does that
const { summary, actionItems } = await summarize.run(asData('transcript', transcript));
```

The prompt's text is instructions only. What it works on (a transcript, an email) goes in the
message you `run` it with, delimited, so the model reads it as data.

## Your own errors

An expected failure is a `PromptError` with a `code`: `output_invalid` or `unavailable` (the
provider stayed down through every retry, so it's worth trying later). If the rest of your app
already handles its own errors, translate them once:

```ts
const prompts = createPrompts({
  log,
  toError: (error) => new AppError(error.code === 'unavailable' ? 'retry_later' : 'bad_output', error.message),
});
```

## Calls that aren't one prompt and one answer

Agent steps with tools, streamed text and embeddings use the same retries and logging:

```ts
const startedAt = performance.now();
const result = await prompts.withRetries({ timeoutMs: 20_000 }, (signal) =>
  generateText({ model, messages, tools, maxRetries: 0, abortSignal: signal }),
);
const costUsd = prompts.record({
  task: 'agent',
  model: 'openai:gpt-x',
  startedAt,
  inputTokens: result.usage.inputTokens ?? 0,
  cachedInputTokens: result.usage.inputTokenDetails.cacheReadTokens ?? 0,
  outputTokens: result.usage.outputTokens ?? 0,
});
```

Set `maxRetries: 0` on the SDK call: the SDK's own retries would retry anything.

`prompts.call` is a one-off call with its own schema, for a caller that asks many different
questions of one prompt (an eval's judge).
