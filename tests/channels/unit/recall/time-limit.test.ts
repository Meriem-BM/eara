import { createRecallClient, meetingTimeIsUp } from '@eara/channels';
import { expect, it } from 'vitest';

// How long a company's meetings may run in a day, counted from what Recall says of its bots.

const COMPANY = '00000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-12-08T15:00:00Z');

const change = (code: string, created_at: string) => ({ code, created_at, sub_code: null });
const bot = (...status_changes: ReturnType<typeof change>[]) => ({ id: 'bot', status_changes });

function recallWith(...pages: ReturnType<typeof bot>[][]) {
  const asked: string[] = [];
  const recall = createRecallClient({
    apiKey: 'key',
    region: 'us-west-2',
    fetch: async (url) => {
      asked.push(url);
      const page = Number(new URL(url).searchParams.get('page'));
      const next = page < pages.length ? 'https://elsewhere.test/' : null;
      return Response.json({ next, previous: null, results: pages[page - 1] });
    },
  });
  return { recall, asked };
}

const anHour = bot(
  change('joining_call', '2026-12-08T08:58:00Z'),
  change('in_call_not_recording', '2026-12-08T09:00:00Z'),
  change('in_call_recording', '2026-12-08T09:00:02Z'),
  change('call_ended', '2026-12-08T10:00:00Z'),
  change('done', '2026-12-08T10:03:00Z'),
);
const onSinceHalfPastTwo = bot(change('in_call_recording', '2026-12-08T14:30:00Z'));

it('adds up the meetings that ended and the ones still on, over every page', async () => {
  const { recall, asked } = recallWith([anHour], [onSinceHalfPastTwo]);
  expect(await meetingTimeIsUp({ recall, dailyMinutes: 91 }, COMPANY, NOW, NOW)).toBe(false);
  expect(await meetingTimeIsUp({ recall, dailyMinutes: 90 }, COMPANY, NOW, NOW)).toBe(true);
  // The key only ever goes to Recall, whatever address the next page is said to have.
  expect(asked.slice(0, 2)).toEqual(
    [1, 2].map(
      (page) =>
        `https://us-west-2.recall.ai/api/v1/bot/?metadata__workspace_id=${COMPANY}&join_at_after=2026-12-07&page=${page}`,
    ),
  );
});

it('counts only that day, and no time for a bot that never got in', async () => {
  const overMidnight = bot(
    change('in_call_recording', '2026-12-07T23:00:00Z'),
    change('call_ended', '2026-12-08T00:20:00Z'),
  );
  const neverIn = bot(
    change('in_waiting_room', '2026-12-08T09:00:00Z'),
    change('call_ended', '2026-12-08T09:20:00Z'),
  );
  const { recall } = recallWith([overMidnight, neverIn]);
  expect(await meetingTimeIsUp({ recall, dailyMinutes: 21 }, COMPANY, NOW, NOW)).toBe(false);
  expect(await meetingTimeIsUp({ recall, dailyMinutes: 20 }, COMPANY, NOW, NOW)).toBe(true);
  const tomorrow = new Date('2026-12-09T00:10:00Z');
  expect(await meetingTimeIsUp({ recall, dailyMinutes: 1 }, COMPANY, tomorrow, NOW)).toBe(false);
});
