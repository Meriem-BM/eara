// Spike: extracts records from the last test meeting with the current prompt and
// prints them. Stores nothing.
import { readFileSync } from 'node:fs';
import { createRecallClient, toTranscriptInput } from '@eara/channels';
import { createModels, readLlmEnv } from '@eara/llm';

const last = JSON.parse(readFileSync(new URL('./.last-meeting.json', import.meta.url), 'utf8'));
const recall = createRecallClient({
  apiKey: process.env.RECALL_API_KEY ?? '',
  region: process.env.RECALL_REGION ?? '',
  fetch: (url, init) => fetch(url, init),
});
const startedAt = new Date(last.startedAt);
const input = toTranscriptInput(
  last.botId,
  { title: last.title, startedAt, seriesKey: null, invitees: [] },
  await recall.transcript(last.botId),
);
const models = await createModels(readLlmEnv(process.env), () => {});
const speakerName = (name: string) => (name === 'Meriem' ? 'Sara Lindqvist' : name);
const runs = Number(process.argv[2] ?? 1);
for (let run = 1; run <= runs; run += 1) {
  const output = await models.extractor.extract({
    channel: 'meeting',
    title: last.title,
    participants: ['Sara Lindqvist'],
    episode: input.turns.map((turn) => ({
      at: new Date(startedAt.getTime() + turn.startMs),
      speaker: speakerName(turn.speaker),
      text: turn.text,
    })),
    previousEpisode: [],
  });
  console.log(`run ${run}:`);
  for (const record of output.records) console.log(`  ${record.kind}: ${record.content}`);
}
