import type { AnswerInput, AnswerOutput } from '@eara/core';
import { meeting, said } from '@support/fixtures/conversations.ts';
import {
  type Api,
  admin,
  app,
  closeDatabases,
  headers,
  ingest,
  models,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

// The whole read path, end to end: HTTP → memory → Postgres as app_user with RLS
// on. Only the models are fakes. These are leak tests too: never skip them.

const BOTH = [{ name: 'Sara Lindqvist' }, { name: 'Lina Haddad' }];
const SARA_ONLY = [{ name: 'Sara Lindqvist' }];
const shared = meeting(
  'weekly-11-12',
  BOTH,
  [['Sara Lindqvist', 'We launch on December 1.']],
  '2026-11-12T13:00:00Z',
);
const saraOnly = meeting(
  'sara-solo',
  SARA_ONLY,
  [['Sara Lindqvist', 'We moved the launch to January 20.']],
  '2026-11-19T09:00:00Z',
);

/** Cites the first item containing `quote`; keeps every input so tests can see what the model saw. */
const shown: AnswerInput[] = [];
const citing =
  (answer: string, quote: string) =>
  (input: AnswerInput): AnswerOutput => {
    shown.push(input);
    const item = input.items.find((candidate) => candidate.text.includes(quote));
    return item === undefined
      ? { answer: '', abstained: true, citations: [] }
      : { answer, abstained: false, citations: [{ id: item.id, quote }] };
  };

const AnswerBody = z.object({
  answer: z.string(),
  abstained: z.boolean(),
  citations: z.array(
    z.object({
      type: z.string(),
      id: z.uuid(),
      quote: z.string(),
      source: z.object({
        threadId: z.uuid(),
        threadTitle: z.string().nullable(),
        occurredAt: z.iso.datetime(),
        startMs: z.number().nullable(),
        speaker: z.string().nullable(),
      }),
    }),
  ),
});
const RecordsBody = z.object({
  records: z.array(z.object({ id: z.uuid(), content: z.string(), current: z.boolean() }).loose()),
});

async function askAs(api: Api, personId: string, question: string) {
  const response = await api.request('/ask', {
    method: 'POST',
    headers: await headers(personId),
    body: JSON.stringify({ question }),
  });
  expect(response.status).toBe(200);
  return AnswerBody.parse(await response.json());
}

async function recordsAs(api: Api, personId: string, query = '') {
  const response = await api.request(`/records${query}`, { headers: await headers(personId) });
  expect(response.status).toBe(200);
  return RecordsBody.parse(await response.json()).records;
}

/** Decided with Lina in the room, then moved in a meeting only Sara attended. */
async function launchMovedWithoutLina(api: Api) {
  models.extracted = [
    said({ quote: 'We launch on December 1.', speaker: 'Sara Lindqvist' }),
    said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' }),
  ];
  const { threadId: sharedThread } = await ingest(api, people.sara, shared);
  models.resolve = (input) => {
    const target = input.existing[0];
    return target === undefined
      ? { result: 'new', reason: '' }
      : { result: 'supersedes', targetId: target.id, reason: 'moved' };
  };
  const { threadId: privateThread } = await ingest(api, people.sara, saraOnly);
  return { sharedThread, privateThread };
}

beforeEach(async () => {
  await seedWorkspace();
  shown.length = 0;
  models.plan = () => ({
    searchText: 'launch',
    entities: ['Launch'],
    people: [],
    conversations: [],
    kinds: [],
    timeRef: {},
    wantsHistory: true,
    wantsWording: false,
  });
});
afterAll(closeDatabases);

describe('POST /ask with the agent on', () => {
  it('answers through the agent and returns its run id', async () => {
    const api = app({
      agent: [[{ name: 'answer', input: { answer: '', abstained: true, citations: [] } }]],
    });

    const response = await api.request('/ask', {
      method: 'POST',
      headers: await headers(people.sara),
      body: JSON.stringify({ question: 'When do we launch?' }),
    });

    expect(response.status).toBe(200);
    const body = AnswerBody.extend({ runId: z.uuid() }).parse(await response.json());
    expect(body.answer).toBe("I don't have anything on that yet.");
    const runs = await admin
      .selectFrom('agent_runs')
      .select(['id', 'origin', 'outcome'])
      .where('workspace_id', '=', W)
      .execute();
    expect(runs).toEqual([{ id: body.runId, origin: 'api', outcome: 'insufficient_evidence' }]);
  });
});

describe('POST /ask', () => {
  it('answers Sara from her private meeting, with a receipt', async () => {
    const api = app();
    const { privateThread } = await launchMovedWithoutLina(api);
    models.answer = citing('January 20.', 'We moved the launch to January 20.');

    const answer = await askAs(api, people.sara, 'When do we launch?');

    expect(answer).toMatchObject({
      answer: 'January 20.',
      abstained: false,
      citations: [
        {
          type: 'record',
          quote: 'We moved the launch to January 20.',
          source: {
            threadId: privateThread,
            threadTitle: 'Fernway weekly',
            occurredAt: '2026-11-19T09:00:00.000Z',
            startMs: 0,
            speaker: 'Sara Lindqvist',
          },
        },
      ],
    });
  });

  it("gives Lina the date she was told, and the model never sees the meeting she wasn't in", async () => {
    const api = app();
    await launchMovedWithoutLina(api);
    models.answer = citing('December 1.', 'We launch on December 1.');

    const answer = await askAs(api, people.lina, 'When do we launch?');

    expect(answer.answer).toBe('December 1.');
    expect(answer.citations).toMatchObject([{ type: 'record', quote: 'We launch on December 1.' }]);
    const seen = JSON.stringify(shown);
    expect(seen).not.toMatch(/January|moved|replaced|Earlier version/i);

    const logged = await admin
      .selectFrom('answers')
      .select(['asker_id', 'surface', 'abstained', 'record_ids', 'episode_ids'])
      .where('workspace_id', '=', W)
      .execute();
    expect(logged).toEqual([
      {
        asker_id: people.lina,
        surface: 'api',
        abstained: false,
        record_ids: [answer.citations[0]?.id],
        episode_ids: expect.any(Array),
      },
    ]);
  });
});

describe('GET /records', () => {
  it('counts what each person can see, and refuses a day it cannot read', async () => {
    const api = app();
    await launchMovedWithoutLina(api);
    const counts = async (personId: string, query: string) =>
      api.request(`/records/counts${query}`, { headers: await headers(personId) });

    const lina = await counts(people.lina, '?today=2026-12-17');
    expect(lina.status).toBe(200);
    expect(await lina.json()).toEqual({ current: 1, openCommitments: 0, lateCommitments: 0 });
    expect((await counts(people.lina, '?today=tomorrow')).status).toBe(400);
  });

  it('shows each person the versions they can see, and no trace of the others', async () => {
    const api = app();
    await launchMovedWithoutLina(api);

    const lina = await recordsAs(api, people.lina, '?includeHistory=true');
    expect(lina.map((r) => [r.content, r.current])).toEqual([['We launch on December 1.', true]]);
    expect(Object.keys(lina[0] ?? {})).not.toContain('validTo');

    const sara = await recordsAs(
      api,
      people.sara,
      '?includeHistory=true&kind=decision&entity=launch',
    );
    expect(sara.map((r) => [r.content, r.current])).toEqual([
      ['We moved the launch to January 20.', true],
      ['We launch on December 1.', false],
    ]);
    expect(await recordsAs(api, people.sara)).toHaveLength(1);
  });

  it("gives the chain's history to Sara, and not_found to Lina for the private version", async () => {
    const api = app();
    await launchMovedWithoutLina(api);
    const [newest] = await recordsAs(api, people.sara);

    const forSara = await api.request(`/records/${newest?.id}/history`, {
      headers: await headers(people.sara),
    });
    expect(forSara.status).toBe(200);
    const history = z
      .object({ versions: z.array(z.object({ content: z.string() }).loose()) })
      .parse(await forSara.json());
    expect(history.versions.map((v) => v.content)).toEqual([
      'We launch on December 1.',
      'We moved the launch to January 20.',
    ]);

    const forLina = await api.request(`/records/${newest?.id}/history`, {
      headers: await headers(people.lina),
    });
    expect(forLina.status).toBe(404);
  });
});
