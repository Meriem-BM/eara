import type { Extractor } from '@eara/core';
import { transcriptBatch } from '@memory/ingestion/batch.ts';
import { prepareBatch } from '@memory/ingestion/prepare/prepare.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { SARA } from '@support/fixtures/people.ts';
import { fakeEmbedder } from '@support/mocks/models.ts';
import { expect, it } from 'vitest';

function prepareMeeting(extract: Extractor['extract']) {
  const transcript = meeting('long', [SARA], []);
  transcript.turns = Array.from({ length: 9 }, (_, index) => ({
    speaker: 'Sara Lindqvist',
    text: `Decision number ${index}.`,
    startMs: index * 120_000,
    endMs: index * 120_000 + 1000,
  }));
  return prepareBatch(
    { embedder: fakeEmbedder(), extractor: { version: 'test', extract } },
    transcriptBatch(transcript),
    [],
  );
}

it('bounds concurrent extraction and keeps every record with its source episode', async () => {
  let active = 0;
  let peak = 0;
  const batch = await prepareMeeting(async ({ episode }) => {
    const line = episode[0];
    if (!line) throw new Error('missing episode');
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    if (line.text.includes('0')) await Promise.resolve();
    active--;
    return { records: [said({ speaker: line.speaker, quote: line.text })] };
  });
  expect(peak).toBe(4);
  expect(
    batch.records.map(({ episodeIndex, checked }) => [episodeIndex, checked.extracted.quote]),
  ).toEqual(Array.from({ length: 9 }, (_, index) => [index, `Decision number ${index}.`]));
});

it('stops starting extractions after a provider failure', async () => {
  let started = 0;
  await expect(
    prepareMeeting(async () => {
      started++;
      throw new Error('provider unavailable');
    }),
  ).rejects.toThrow('provider unavailable');
  expect(started).toBeLessThanOrEqual(4);
});
