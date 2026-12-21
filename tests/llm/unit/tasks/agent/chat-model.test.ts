import { EaraError, type StepInput } from '@eara/core';
import { createChatModel } from '@llm/tasks/agent/chat-model.ts';
import { callingTools, captureLogs } from '@support/mocks/ai-sdk.ts';
import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const tools: StepInput['tools'] = [
  {
    name: 'search_memory',
    description: 'Search what the team remembers.',
    input: z.object({ query: z.string() }),
  },
  {
    name: 'answer',
    description: 'Finish with the answer.',
    input: z.object({ answer: z.string() }),
  },
];

const chatModelOver = (model: ReturnType<typeof callingTools>) => {
  const logs = captureLogs();
  const chat = createChatModel({
    model,
    modelRef: 'openai:mock-model',
    prompt: 'AGENT PROMPT',
    promptVersion: 1,
    timeoutMs: 5_000,
    prompts: logs.prompts,
  });
  return { chat, logs };
};

describe('createChatModel', () => {
  it('returns the tool calls the model made, as written, with tokens', async () => {
    const model = callingTools(
      { id: 'c1', name: 'search_memory', input: { query: 'launch' } },
      { id: 'c2', name: 'search_memory', input: { wrong: 1 } },
    );
    const { chat, logs } = chatModelOver(model);

    const step = await chat.step({ messages: [{ role: 'user', content: 'When?' }], tools });

    expect(step).toEqual({
      toolCalls: [
        { id: 'c1', name: 'search_memory', input: { query: 'launch' } },
        // Left for the agent to reject, so the model hears why.
        { id: 'c2', name: 'search_memory', input: { wrong: 1 } },
      ],
      inputTokens: 120,
      outputTokens: 30,
      costUsd: null,
    });
    expect(chat.version).toMatch(/^agent@v1-[0-9a-f]{6}\/openai:mock-model$/);
    expect(logs.entries.map((entry) => entry.task)).toEqual(['agent']);
  });

  it('requires a tool call, and offers only the named tools when asked to', async () => {
    const model = callingTools({ id: 'c1', name: 'answer', input: { answer: 'Feb 3.' } });
    const { chat } = chatModelOver(model);

    await chat.step({ messages: [{ role: 'user', content: 'When?' }], tools, only: ['answer'] });

    const [call] = model.doGenerateCalls;
    expect(call?.toolChoice).toEqual({ type: 'required' });
    expect(call?.tools?.map((tool) => tool.name)).toEqual(['answer']);
  });

  it('sends earlier tool calls and their results back as tool messages', async () => {
    const model = callingTools({ id: 'c2', name: 'answer', input: { answer: 'Feb 3.' } });
    const { chat } = chatModelOver(model);

    await chat.step({
      messages: [
        { role: 'user', content: 'When?' },
        {
          role: 'assistant',
          toolCalls: [{ id: 'c1', name: 'search_memory', input: { query: 'x' } }],
        },
        {
          role: 'tool',
          results: [
            { callId: 'c1', name: 'search_memory', output: '{"results":[]}', isError: false },
          ],
        },
      ],
      tools,
    });

    const prompt = model.doGenerateCalls[0]?.prompt ?? [];
    expect(prompt.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(JSON.stringify(prompt[3])).toContain('"toolCallId":"c1"');
  });

  it('stops at once without retrying when the run is cancelled', async () => {
    let calls = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        calls += 1;
        throw new DOMException('The operation timed out.', 'TimeoutError');
      },
    });
    const { chat } = chatModelOver(model);
    const cancelled = new AbortController();
    cancelled.abort();

    await expect(
      chat.step({
        messages: [{ role: 'user', content: 'When?' }],
        tools,
        signal: cancelled.signal,
      }),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });

  it('reports a provider that stays down as unavailable, the error the agent retries on', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new APICallError({
          message: 'overloaded',
          url: 'https://example.test',
          statusCode: 503,
          requestBodyValues: {},
        });
      },
    });
    const chat = createChatModel({
      model,
      modelRef: 'openai:mock-model',
      prompt: 'AGENT PROMPT',
      promptVersion: 1,
      timeoutMs: 5_000,
      retryDelayMs: 1,
      prompts: captureLogs().prompts,
    });
    const step = chat.step({ messages: [{ role: 'user', content: 'When?' }], tools });
    await expect(step).rejects.toBeInstanceOf(EaraError);
    await expect(step).rejects.toMatchObject({ code: 'unavailable' });
  });
});
