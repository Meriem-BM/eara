import { en } from '@agent/wording/en.ts';
import { TOOLS, type ToolContext } from '@eara/agent';
import { expect, it } from 'vitest';

// Joining a meeting from a chat: only by a link the asker wrote.

const LINK = 'https://meet.google.com/abc-defg-hij';

function joining(words: string[], timeIsUp = false) {
  const joined: unknown[] = [];
  const ctx = {
    scope: { workspaceId: 'w', personId: 'p' },
    meetings: {
      words,
      service: {
        linkIn: (text: string) => (text.includes(LINK) ? LINK : null),
        join: async (_: unknown, meeting: unknown) => void joined.push(meeting),
        joined: async () => false,
        timeIsUp: async () => timeIsUp,
      },
    },
    wording: en,
  } as unknown as ToolContext;
  const tool = TOOLS.find(({ name }) => name === 'join_meeting');
  if (tool?.effect !== 'action') throw new Error('no join_meeting');
  return { ctx, tool, joined };
}

it('goes to the meeting whose link they sent, without asking again', async () => {
  const { ctx, tool, joined } = joining([`can you join ${LINK} please`]);
  expect(tool.approval).toBe('none');
  const checked = await tool.check(ctx, { title: 'Pricing sync' });
  if (!checked.ok) throw new Error(checked.error.message);
  const done = await tool.call(ctx, checked.change, 'key-1');
  expect(joined).toEqual([{ link: LINK, title: 'Pricing sync', key: 'key-1' }]);
  expect(done).toMatchObject({ ok: true });
});

it('asks for the link when they gave none', async () => {
  const { ctx, tool } = joining(['join my meeting']);
  expect(await tool.check(ctx, {})).toMatchObject({
    ok: false,
    error: { message: en.meetings.sendLink },
  });
});

it('says so when the company has no meeting time left today', async () => {
  const { ctx, tool } = joining([`join ${LINK}`], true);
  expect(await tool.check(ctx, {})).toMatchObject({
    ok: false,
    error: { message: en.meetings.noTimeLeft },
  });
});
