import { defineActionTool, defineReadTool, type Tool, type ToolContext } from '@eara/agent';
import type { TracedToolStep } from '@eara/core';
import { recordCalls } from '@evals/common/setup/tool-calls.ts';
import { expect, it } from 'vitest';
import { z } from 'zod';

const input = z.object({ start: z.string() });
const done = { receipts: [{ type: 'live' as const, id: 'one', text: 'Booked at ten.' }] };
const readDay = defineReadTool({
  name: 'read_day',
  description: 'Reads a day.',
  input,
  surfaces: ['chat'],
  run: async (_ctx, { start }) => ({ receipts: [], data: { start } }),
});
const book = defineActionTool({
  name: 'book',
  description: 'Books.',
  input,
  change: input,
  surfaces: ['chat'],
  approval: 'none',
  prepare: async (_ctx, change) => ({ description: 'Book it.', change }),
  run: async () => done,
});

/** A step as it is kept after a run that read a calendar. */
const emptied = (tool: string, errorCode: string | null = null): TracedToolStep => ({
  kind: 'tool',
  tool,
  input: null,
  output: null,
  found: 0,
  receiptIds: [],
  errorCode,
  startedAt: new Date(0),
  latencyMs: 1,
  cached: false,
  retries: 0,
});

async function call(tool: Tool | undefined, start: string) {
  if (tool === undefined || tool.effect === 'terminal') throw new Error('not a tool to call');
  await tool.call({} as ToolContext, { start }, 'key');
}

it('puts back what each call was given and gave, latest first', async () => {
  const calls = recordCalls([readDay, book]);
  const [read, booking] = calls.tools;
  await call(read, 'Monday');
  await call(read, 'Tuesday');
  await call(booking, 'ten');
  const steps = [emptied('read_day', 'timeout'), emptied('read_day'), emptied('read_day')];
  expect(calls.putBack([...steps, emptied('book')])).toMatchObject([
    { input: null },
    { input: { start: 'Monday' }, output: '{"start":"Monday"}' },
    { input: { start: 'Tuesday' } },
    { input: { start: 'ten' }, output: 'Booked at ten.' },
  ]);
});

it('never takes a change that only waits for a yes for one that was made', () => {
  const [step] = recordCalls([book]).putBack([emptied('book')]);
  expect(step).toMatchObject({ input: null, output: 'proposed' });
});

it('leaves a step that kept its words alone', async () => {
  const calls = recordCalls([book]);
  await call(calls.tools[0], 'ten');
  const kept = { ...emptied('book'), input: { start: 'nine' }, output: 'Booked.' };
  expect(calls.putBack([kept])).toEqual([kept]);
});
