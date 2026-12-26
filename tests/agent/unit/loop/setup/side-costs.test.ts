import type { AgentDeps } from '@agent/loop/deps.ts';
import { countSideCosts } from '@agent/loop/setup/side-costs.ts';
import { NOTHING_SPENT } from '@eara/runtime';
import { expect, it } from 'vitest';

it("adds what a run's side calls cost to what it spent, before it opened and after", async () => {
  const { deps, countOn } = countSideCosts<Pick<AgentDeps, 'replies' | 'instructions'>>({
    replies: {
      version: 'confirmation@fake',
      read: async (_, onCost) => {
        onCost?.(0.01);
        return 'other';
      },
    },
    instructions: {
      version: 'instructions@fake',
      check: async (_, options) => {
        options?.onCost?.(0.02);
        throw new Error('paid for, then unreadable');
      },
    },
  });
  await deps.replies?.read({ reply: 'sí', expecting: 'decision' });
  const spent = { ...NOTHING_SPENT };
  countOn(spent);
  expect(spent.costUsd).toBeCloseTo(0.01);
  await expect(deps.instructions?.check(['x'])).rejects.toThrow();
  expect(spent.costUsd).toBeCloseTo(0.03);
});
