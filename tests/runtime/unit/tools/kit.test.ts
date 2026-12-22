import { createToolKit } from '@eara/runtime';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

class NotFound extends Error {}

const kit = createToolKit<{ userId: string }, string>({
  expected: (error) =>
    error instanceof NotFound ? { code: 'not_found', message: error.message } : null,
});

const lookUp = kit.defineReadTool({
  name: 'look_up',
  description: 'Looks a word up.',
  input: z.object({ word: z.string().min(1) }),
  run: async (_ctx, { word }) => {
    if (word === 'missing') throw new NotFound('No such word.');
    if (word === 'broken') throw new Error('database down');
    return `${word}: found`;
  },
});

describe('tools from the kit', () => {
  const ctx = { userId: 'u1' };

  it('gives the model bad input and expected failures back, to recover from', async () => {
    expect(await lookUp.call(ctx, { word: 'tide' })).toEqual({ ok: true, output: 'tide: found' });
    expect(await lookUp.call(ctx, { word: '' })).toMatchObject({
      ok: false,
      error: { code: 'invalid_input' },
    });
    expect(await lookUp.call(ctx, { word: 'missing' })).toEqual({
      ok: false,
      error: { code: 'not_found', message: 'No such word.' },
    });
  });

  it('throws any other failure: it fails the run', async () => {
    await expect(lookUp.call(ctx, { word: 'broken' })).rejects.toThrow('database down');
  });
});

describe('actions from the kit', () => {
  const action = {
    name: 'close_issue',
    description: 'Closes an issue.',
    input: z.object({ number: z.number() }),
    run: async () => 'closed',
  };
  const rules = {
    approval: 'ask',
    authorize: async () => null,
    describe: async () => 'Close issue #12.',
  } as const;
  const { approval, authorize, describe: words } = rules;

  it("won't compile until it says who approves it, who may do it and what it will do", () => {
    // @ts-expect-error approval is missing
    kit.defineActionTool({ ...action, authorize, describe: words });
    // @ts-expect-error authorize is missing
    kit.defineActionTool({ ...action, approval, describe: words });
    // @ts-expect-error describe is missing
    kit.defineActionTool({ ...action, approval, authorize });
    expect(kit.defineActionTool({ ...action, ...rules }).approval).toBe('ask');
  });
});
