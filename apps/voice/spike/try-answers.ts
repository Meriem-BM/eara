// Throwaway: the worker's search + voice answer over the Fernway eval questions, as Sara.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createModels, readLlmEnv } from '@eara/llm';
import { createMemoryReader } from '@eara/memory';
import { createDatabase, createPgScopedStore } from '@eara/storage';
import { createRoom } from '../src/session/room.ts';

const pg = createRequire(import.meta.url)('../../../packages/storage/node_modules/pg');
const admin = new pg.Client({ connectionString: process.env.DATABASE_ADMIN_URL });
await admin.connect();
const { rows } = await admin.query(
  `select w.id as workspace_id, p.id as person_id from workspaces w join people p on p.workspace_id = w.id and p.role = 'owner' where w.name = 'Fernway (evals)'`,
);
await admin.end();
const owner = rows[0];
const models = await createModels(readLlmEnv(process.env), (e) =>
  console.log('  call', e.task, e.model, `${e.latencyMs} ms`),
);
const reader = createMemoryReader({
  scopedStore: createPgScopedStore(createDatabase(process.env.DATABASE_URL ?? '')),
  embedder: models.embedder,
  planner: models.voicePlanner,
  answerer: models.answerer,
  clock: { now: () => new Date() },
  ids: { uuid: () => crypto.randomUUID() },
});
const room = createRoom({
  session: {
    workspaceId: owner.workspace_id,
    joinerId: owner.person_id,
    title: 'Fernway weekly',
    seriesKey: null,
    expiresAt: 0,
  },
  reader,
  botName: 'Eara',
  onNamesChanged: () => {},
});
await room.joined({ id: '1', name: 'Sara Lindqvist', email: null });
const questions = JSON.parse(readFileSync('evals/fixtures/fernway/questions.json', 'utf8'))
  .filter((q: { question: string }) =>
    [
      'When does Fernway launch?',
      "What are Lina's open commitments?",
      'When is the Fernway security audit?',
      'Did Omar send the revised contract to Jonas?',
    ].includes(q.question),
  )
  .slice(0, 4);
for (const q of questions) {
  const t = performance.now();
  const found = await room.search(q.question);
  const searchMs = Math.round(performance.now() - t);
  const { text } = await models.voiceAnswerer.stream(
    { question: q.question, recent: [], found: found.text, names: room.keyterms() },
    () => {},
    new AbortController().signal,
  );
  console.log(
    `Q: ${q.question}\n  expected: ${JSON.stringify(q.expected.answerIncludes)}${q.expected.abstain ? ' (abstain)' : ''}\n  found (${searchMs} ms, ${found.text.split('\n').length} lines): ${found.text.slice(0, 160).replace(/\n/g, ' | ')}\n  said: ${text}\n`,
  );
}
process.exit(0);
