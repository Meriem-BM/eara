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
  const ctx = { userId: 'u1' };
  const action = {
    name: 'close_issue',
    description: 'Closes an issue.',
    input: z.object({ title: z.string() }),
    run: async () => 'closed',
  };
  const change = z.object({ number: z.number() });
  const approval = 'ask' as const;
  const prepare = async () => ({ description: 'Close issue #12.', change: { number: 12 } });

  it("won't compile until it says who approves it, what it may do and what is kept", () => {
    // @ts-expect-error approval is missing
    kit.defineActionTool({ ...action, change, prepare });
    // @ts-expect-error prepare is missing
    kit.defineActionTool({ ...action, change, approval });
    // @ts-expect-error change is missing
    kit.defineActionTool({ ...action, approval, prepare });
    expect(kit.defineActionTool({ ...action, change, approval, prepare }).approval).toBe('ask');
  });

  it('runs with exactly the change it described, not with what the model wrote', async () => {
    const closed: number[] = [];
    const close = kit.defineActionTool({
      ...action,
      change,
      approval,
      prepare,
      run: async (_ctx, { number }) => {
        closed.push(number);
        return 'closed';
      },
    });
    const checked = await close.check(ctx, { title: 'Login is slow' });
    expect(checked).toEqual({
      ok: true,
      description: 'Close issue #12.',
      change: { number: 12 },
    });
    expect(await close.call(ctx, { title: 'Login is slow' }, 'key')).toMatchObject({ ok: false });
    expect(await close.call(ctx, checked.ok && checked.change, 'key')).toMatchObject({ ok: true });
    expect(closed).toEqual([12]);
  });

  it('says why when it may not go ahead', async () => {
    const close = kit.defineActionTool({
      ...action,
      change,
      approval,
      prepare: async () => ({ refusal: 'Only the owner can.' }),
    });
    expect(await close.check(ctx, { title: 'x' })).toEqual({
      ok: false,
      error: { code: 'not_authorized', message: 'Only the owner can.' },
    });
  });
});
