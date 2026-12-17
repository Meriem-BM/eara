import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { createRecallClient, toTranscriptInput } from '@eara/channels';
import { IngestResult, isEaraError } from '@eara/core';
import { z } from 'zod';

const env = z
  .object({
    RECALL_API_KEY: z.string().min(1),
    RECALL_REGION: z.string().min(1),
    EARA_TOKEN: z.string().min(1),
    PORT: z.coerce.number().int().positive().default(8787),
  })
  .parse(process.env);

const meeting = z
  .object({
    botId: z.string().min(1),
    workspaceId: z.uuid(),
    title: z.string().min(1),
    startedAt: z.iso.datetime({ offset: true }),
  })
  .parse(JSON.parse(readFileSync(new URL('./.last-meeting.json', import.meta.url), 'utf8')));

const recall = createRecallClient({ apiKey: env.RECALL_API_KEY, region: env.RECALL_REGION, fetch });

async function waitForTranscript() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await recall.transcript(meeting.botId);
    } catch (error) {
      if (!isEaraError(error) || error.code !== 'channel_unavailable' || attempt >= 40) throw error;
      await wait(15_000);
    }
  }
}

const input = toTranscriptInput(
  meeting.botId,
  { title: meeting.title, startedAt: new Date(meeting.startedAt), seriesKey: null, invitees: [] },
  await waitForTranscript(),
);

if (input.turns.length === 0) {
  console.log('No speech to ingest.');
} else {
  const response = await fetch(`http://localhost:${env.PORT}/ingest/transcript`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.EARA_TOKEN}`,
      'x-workspace-id': meeting.workspaceId,
      'content-type': 'application/json',
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error(`Ingestion failed (HTTP ${response.status})`);
  const { threadId, episodes, records } = IngestResult.parse(await response.json());
  console.log({ threadId, episodes, records });
}
