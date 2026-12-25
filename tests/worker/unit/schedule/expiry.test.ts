import { eraseWhatIsDue } from '@worker/schedule/expiry.ts';
import { expect, it, vi } from 'vitest';

it("erases past each company's own limit, and people a month after they left", async () => {
  const expireConversations = vi.fn(async () => ({ episodes: 2, answers: 1 }));
  const eraseRemovedMember = vi.fn(async () => true);
  const removedBefore = vi.fn(async () => [{ workspaceId: 'w2', personId: 'p' }]);

  const erased = await eraseWhatIsDue({
    exports: { queueAgain: async () => {} },
    clock: { now: () => new Date('2026-12-31T00:00:00Z') },
    directory: { limited: async () => [{ workspaceId: 'w1', keepDays: 90 }], removedBefore },
    write: { expireConversations, eraseRemovedMember },
  });

  expect(expireConversations).toHaveBeenCalledWith('w1', new Date('2026-10-02T00:00:00Z'));
  const month = new Date('2026-12-01T00:00:00Z');
  expect(removedBefore).toHaveBeenCalledWith(month);
  expect(eraseRemovedMember).toHaveBeenCalledWith('w2', 'p', month);
  expect(erased).toEqual({ episodes: 2, answers: 1, people: 1 });
});

it('one that fails holds up nobody else', async () => {
  const eraseRemovedMember = vi.fn(async (_: string, personId: string) => {
    if (personId === 'p1') throw new Error('timed out');
    return true;
  });
  const erased = await eraseWhatIsDue({
    exports: { queueAgain: async () => {} },
    clock: { now: () => new Date('2026-12-31T00:00:00Z') },
    directory: {
      limited: async () => [
        { workspaceId: 'w1', keepDays: 90 },
        { workspaceId: 'w2', keepDays: 90 },
      ],
      removedBefore: async () => [
        { workspaceId: 'w3', personId: 'p1' },
        { workspaceId: 'w3', personId: 'p2' },
      ],
    },
    write: {
      expireConversations: async (workspaceId) => {
        if (workspaceId === 'w1') throw new Error('timed out');
        return { episodes: 2, answers: 1 };
      },
      eraseRemovedMember,
    },
  });
  expect(erased).toEqual({ episodes: 2, answers: 1, people: 1 });
});
