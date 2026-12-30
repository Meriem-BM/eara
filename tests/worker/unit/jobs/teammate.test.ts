import { personalNotesHandler } from '@worker/jobs/handlers/notes.ts';
import { teammateMessageHandler } from '@worker/jobs/handlers/teammate.ts';
import type { Personal, PersonalMessage } from '@worker/jobs/personal.ts';
import { expect, it } from 'vitest';

const SARA = { personId: 'sara', name: 'Sara Lindqvist', email: 'sara@example.test' };
const LINA = { personId: 'lina', name: 'Lina Haddad', email: 'lina@example.test' };

/** Only Sara can be reached: Lina linked no chat, and email isn't set up. */
function onlySara() {
  const reached: PersonalMessage[] = [];
  const personal: Personal = {
    byEmail: async () => false,
    send: async ({ personId }, message) => {
      if (personId !== SARA.personId) return null;
      reached.push(message);
      return 'chat';
    },
  };
  return { reached, personal };
}
const progress = { save: async () => {} };

it.each([
  ['cannot be reached', [SARA, LINA]],
  ['left the company', [SARA]],
])(
  'tells who asked when a message goes nowhere, because their teammate %s',
  async (_why, members) => {
    const { reached, personal } = onlySara();
    const handler = teammateMessageHandler({ memberAddresses: async () => members }, personal);
    const job = {
      id: 'job-1',
      kind: 'teammate_message' as const,
      state: null,
      payload: {
        scope: { workspaceId: 'w', personId: SARA.personId },
        to: LINA.personId,
        text: 'The launch moved.',
        meeting: 'Launch sync',
      },
    };
    await expect(handler.run(job, progress)).rejects.toMatchObject({ code: 'channel_unavailable' });
    await handler.giveUp?.(job);
    expect(reached.map(({ text }) => text)).toEqual([expect.stringContaining('The launch moved.')]);
    expect(reached[0]?.text).toMatch(/couldn't/);
  },
);

it('is not done with notes that reached nobody', async () => {
  const handler = personalNotesHandler({
    team: { privateChat: async () => null },
    operations: {
      appliedIn: async () => [{ id: 'n1', input: { request: 'Ask Dana', canDo: false } }],
    },
    personal: { ...onlySara().personal, send: async () => null },
  } as unknown as Parameters<typeof personalNotesHandler>[0]);
  const job = {
    id: 'job-1',
    kind: 'personal_notes' as const,
    state: null,
    payload: { botId: 'b', title: 'Sync', scope: { workspaceId: 'w', personId: 'lina' } },
  };
  await expect(handler.run(job, progress)).rejects.toMatchObject({ code: 'channel_unavailable' });
});
