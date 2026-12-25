import { INTERVIEW } from '@eara/channels';
import { InboundMessage, InterviewStatus } from '@eara/core';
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
const correct = async (as: string, body: unknown) =>
  api.request('/interview/answer', {
    method: 'PUT',
    headers: await headers(as),
    body: JSON.stringify(body),
  });
const status = async (as: string) =>
  (await api.request('/interview', { headers: await headers(as) })).json();

const answersOf = async (as: string) =>
  InterviewStatus.parse(await status(as)).questions.map((question) => question.answer);

const waitingTexts = async () => {
  const rows = await admin
    .selectFrom('inbound_messages')
    .select('payload')
    .where('workspace_id', '=', W)
    .where('status', '=', 'pending')
    .execute();
  return rows.map(({ payload }) => InboundMessage.parse(payload).message.text);
};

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
    expect(await status(people.sara)).toMatchObject({
      step: 0,
      active: false,
      canAnswer: true,
      firstQuestion: null,
    });
    expect(InterviewStatus.parse(await status(people.sara)).questions[0]).toEqual({
      topic: 'What Fernway does',
      question: INTERVIEW.questions[0],
      example: expect.stringContaining('We make scheduling software'),
      answer: null,
    });
    const res = await answer(people.sara, { step: 0, text: 'We sell payroll to bakeries.' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ step: 1 });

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
      step: INTERVIEW.questions.length,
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

  it('gives the owner their own answers back, and nobody else', async () => {
    await answer(people.sara, { step: 0, text: 'We sell payroll to bakeries.' });
    expect(await answersOf(people.sara)).toEqual([
      'We sell payroll to bakeries.',
      ...INTERVIEW.questions.slice(1).map(() => null),
    ]);
    expect(await answersOf(people.lina)).toEqual(INTERVIEW.questions.map(() => null));
  });

  it('a corrected answer takes the place of the one still waiting to be read', async () => {
    await answer(people.sara, { step: 0, text: 'We sell payroll to bakeries.' });
    const res = await correct(people.sara, { step: 0, text: 'We sell payroll to cafés.' });
    expect(res.status).toBe(200);
    expect(await waitingTexts()).toEqual([
      `Q: ${INTERVIEW.questions[0]}\nA: We sell payroll to cafés.`,
    ]);
    expect((await answersOf(people.sara))[0]).toBe('We sell payroll to cafés.');
    expect(await status(people.sara)).toMatchObject({ step: 1 });
  });

  it('only the owner corrects an answer, and only one already given', async () => {
    await answer(people.sara, { step: 0, text: 'We sell payroll to bakeries.' });
    expect((await correct(people.lina, { step: 0, text: 'Mine.' })).status).toBe(403);
    expect((await correct(people.sara, { step: 1, text: 'Too early.' })).status).toBe(409);
    expect(await waitingTexts()).toHaveLength(1);
  });

  it('only the owner answers', async () => {
    expect(await status(people.lina)).toMatchObject({ canAnswer: false });
    expect((await answer(people.lina, { step: 0, text: 'Mine.' })).status).toBe(403);
  });
});
