import { INTERVIEW } from '@eara/channels';
import { InboundMessage } from '@eara/core';
import {
  type Api,
  admin,
  app,
  closeDatabases,
  headers,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// The company interview in the web app: the same questions and the same progress as
// in Telegram, each answer kept as company knowledge.

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  api = app();
  // Made at sign-up: where the founder's web answers come in.
  await admin
    .insertInto('connections')
    .values({
      workspace_id: W,
      channel: 'web',
      external_ref: `interview:${W}`,
      owner_id: people.sara,
    })
    .execute();
});
afterAll(closeDatabases);

const answer = async (as: string, body: unknown) =>
  api.request('/interview/answer', {
    method: 'POST',
    headers: await headers(as),
    body: JSON.stringify(body),
  });
const status = async (as: string) =>
  (await api.request('/interview', { headers: await headers(as) })).json();

describe('/interview', () => {
  it('accepts exactly one answer when two tabs submit the same step', async () => {
    const responses = await Promise.all([
      answer(people.sara, { step: 0, text: 'First tab.' }),
      answer(people.sara, { step: 0, text: 'Second tab.' }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await status(people.sara)).toMatchObject({ step: 1, active: false });
    const rows = await admin
      .selectFrom('inbound_messages')
      .select('id')
      .where('workspace_id', '=', W)
      .execute();
    expect(rows).toHaveLength(1);
  });

  it('stores an answer as company knowledge and asks the next question', async () => {
    expect(await status(people.sara)).toEqual({
      step: 0,
      total: 6,
      question: INTERVIEW.questions[0],
      example: expect.stringContaining('We make scheduling software'),
      active: false,
      canAnswer: true,
      firstQuestion: null,
    });
    const res = await answer(people.sara, { step: 0, text: 'We sell payroll to bakeries.' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ step: 1, question: INTERVIEW.questions[1] });

    const rows = await admin
      .selectFrom('inbound_messages')
      .select(['channel', 'thread_external_id', 'payload'])
      .where('workspace_id', '=', W)
      .execute();
    expect(rows).toMatchObject([
      {
        channel: 'web',
        thread_external_id: `interview:${W}`,
        payload: {
          title: 'Company interview',
          sharedWithCompany: true,
          message: { text: `Q: ${INTERVIEW.questions[0]}\nA: We sell payroll to bakeries.` },
        },
      },
    ]);
  });

  it('is read as soon as the last question is answered, and suggests what to ask first', async () => {
    for (const step of INTERVIEW.questions.keys()) {
      await answer(people.sara, { step, text: `Answer ${step}.` });
    }
    const rows = await admin
      .selectFrom('inbound_messages')
      .select('payload')
      .where('workspace_id', '=', W)
      .orderBy('id')
      .execute();
    expect(rows.map(({ payload }) => InboundMessage.parse(payload).endsThread === true)).toEqual([
      ...INTERVIEW.questions.slice(1).map(() => false),
      true,
    ]);
    expect(await status(people.lina)).toMatchObject({
      question: null,
      firstQuestion: "What are this quarter's priorities?",
    });
  });

  it('a web answer leaves the Telegram interview off, so private messages stay private', async () => {
    await answer(people.sara, { step: 0, text: 'We sell payroll to bakeries.' });
    expect(await status(people.sara)).toMatchObject({ step: 1, active: false });
  });

  it('an answer for a step already answered is refused', async () => {
    await answer(people.sara, { step: 0, text: 'First.' });
    expect((await answer(people.sara, { step: 0, text: 'Again.' })).status).toBe(409);
    expect(await status(people.sara)).toMatchObject({ step: 1 });
  });

  it('only the owner answers', async () => {
    expect(await status(people.lina)).toMatchObject({ canAnswer: false });
    expect((await answer(people.lina, { step: 0, text: 'Mine.' })).status).toBe(403);
  });
});
