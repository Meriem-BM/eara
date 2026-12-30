import { followUpChooser } from '@llm/meeting/follow-up.ts';
import { captureLogs, replyingJson } from '@support/mocks/ai-sdk.ts';
import { expect, it } from 'vitest';

const choosing = (reply: unknown) =>
  followUpChooser
    .create({
      model: replyingJson(reply),
      modelRef: 'openai:mock-model',
      prompt: 'CHOICE PROMPT',
      timeoutMs: 5_000,
      prompts: captureLogs().prompts,
    })
    .choose({
      call: { title: 'Call', startedAt: new Date('2026-11-16'), guests: [], team: [], lines: [] },
      sender: 'Nora Quist',
      askerWords: [],
      drafts: ['One.', 'Two.'],
    });
const reading = (draft: number, answer: boolean) => ({ draft, reaction: 'Fine.', answer });

it('gives the position of the draft that was picked', async () => {
  const reply = { readings: [reading(1, false), reading(2, true)], best: 2, missing: null };
  expect(await choosing(reply)).toEqual({ best: 1, missing: null });
});

it('says what the sender has to add to it', async () => {
  const reply = { readings: [reading(1, true)], best: 1, missing: 'Add your mobile number.' };
  expect(await choosing(reply)).toEqual({ best: 0, missing: 'Add your mobile number.' });
});

it.each([
  ['nothing was picked', null],
  ['it wouldn’t answer the one it picked', 1],
  ['it picked one we never gave', 3],
])('picks none when %s', async (_why, best) => {
  const readings = [reading(1, false), reading(2, true), reading(3, true)];
  expect(await choosing({ readings, best, missing: 'Say the price.' })).toEqual({
    best: null,
    missing: 'Say the price.',
  });
});
