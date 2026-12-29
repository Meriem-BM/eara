import { createHmac } from 'node:crypto';
import { said } from '@support/fixtures/conversations.ts';
import {
  type Api,
  admin,
  app,
  channels,
  closeDatabases,
  headers,
  models,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { meetings } from '@support/mocks/services/recall.ts';
import { mail } from '@support/mocks/services/resend.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

// Joining a meeting and remembering it once it ends: API → Recall (faked at fetch)
// → memory → Postgres.

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  meetings.calls = [];
  api = app();
});
afterAll(closeDatabases);

const askToJoin = async () =>
  api.request('/meetings/join', {
    method: 'POST',
    headers: await headers(people.sara),
    body: JSON.stringify({
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      title: 'Launch sync',
    }),
  });

const join = async () => {
  const response = await askToJoin();
  expect(response.status).toBe(200);
  return z.object({ botId: z.string() }).parse(await response.json()).botId;
};

/** Signed the way Recall signs: HMAC-SHA256 over id.timestamp.body with the base64 secret. */
const webhook = (body: string, secret = meetings.webhookSecret) => {
  const id = 'msg_1';
  const timestamp = String(Math.floor(Date.parse('2026-12-08T10:00:00Z') / 1000));
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return api.request('/meetings/recall/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': timestamp,
      'webhook-signature': `v1,${signature}`,
    },
    body,
  });
};

const transcriptDone = (botId: string) =>
  JSON.stringify({
    event: 'transcript.done',
    data: {
      data: { code: 'done' },
      bot: { id: botId, metadata: meetings.created.at(-1)?.metadata },
    },
  });

/** The bot left before it was ever in the meeting, or for some other reason. */
const botLeft = (event: string, sub_code: string) =>
  JSON.stringify({
    event,
    data: {
      data: { code: event.replace('bot.', ''), sub_code },
      bot: { id: meetings.botId, metadata: meetings.created.at(-1)?.metadata },
    },
  });

const threads = () =>
  admin.selectFrom('threads').select('external_id').where('workspace_id', '=', W).execute();

describe('meetings', () => {
  it('sends Eara to a meeting in the name of the member who asked', async () => {
    const botId = await join();
    expect(meetings.created.at(-1)).toMatchObject({
      meeting_url: 'https://meet.google.com/abc-defg-hij',
      bot_name: 'Eara',
      metadata: { workspace_id: W, joiner_id: people.sara, title: 'Launch sync' },
    });
    expect(botId).toBe(meetings.botId);
  });

  it('sends nobody once the company has no meeting time left today', async () => {
    meetings.calls = [['2026-12-08T07:00:00Z', '2026-12-08T09:00:00Z']];
    const before = meetings.created.length;
    expect((await askToJoin()).status).toBe(429);
    expect(meetings.created).toHaveLength(before);
  });

  it('the bot carries the assistant’s name', async () => {
    await admin
      .insertInto('assistants')
      .values({
        workspace_id: W,
        name: 'Nova',
        role: 'Executive Assistant',
        languages: ['en'],
        personality: '',
        timezone: 'UTC',
      })
      .execute();
    await join();
    expect(meetings.created.at(-1)).toMatchObject({ bot_name: 'Nova' });
  });

  it('remembers the meeting once its transcript is ready, once however often Recall says so', async () => {
    const botId = await join();
    expect((await webhook(transcriptDone(botId))).status).toBe(200);
    expect((await webhook(transcriptDone(botId))).status).toBe(200);
    await channels.settle();
    expect(await threads()).toEqual([{ external_id: botId }]);
  });

  it('refuses a webhook Recall did not sign', async () => {
    const botId = await join();
    expect((await webhook(transcriptDone(botId), 'whsec_d3Jvbmctc2VjcmV0')).status).toBe(401);
    await channels.settle();
    expect(await threads()).toEqual([]);
  });

  it('emails what was decided to the teammates who were there, once', async () => {
    models.extracted = [said({ quote: 'Launch moves.', speaker: 'Sara Lindqvist' })];
    const botId = await join();
    await webhook(transcriptDone(botId));
    await channels.settle();
    expect(mail.outbox.map(({ to, subject }) => [to, subject])).toEqual([
      [['api-sara@example.test'], 'Notes from Launch sync'],
    ]);
    expect(mail.outbox[0]?.text).toContain('Decided\n• Launch moves');
  });

  it('sends no notes when there is nothing to say', async () => {
    await webhook(transcriptDone(await join()));
    await channels.settle();
    expect(mail.outbox).toEqual([]);
  });

  it('tells who asked for it when it never got in, once however many ways Recall says so', async () => {
    await join();
    await webhook(botLeft('bot.call_ended', 'timeout_exceeded_waiting_room'));
    await webhook(botLeft('bot.fatal', 'google_meet_knocking_disabled'));
    await channels.settle();
    expect(mail.outbox.map(({ to, subject }) => [to, subject])).toEqual([
      [['api-sara@example.test'], "I couldn't get into Launch sync"],
    ]);
    expect(mail.outbox[0]?.text).toContain('Nobody let me in');
  });

  it('says nothing when it was in the meeting and left', async () => {
    await join();
    await webhook(botLeft('bot.call_ended', 'timeout_exceeded_everyone_left'));
    await webhook(botLeft('bot.fatal', 'bot_errored'));
    await channels.settle();
    expect(mail.outbox).toEqual([]);
  });
});
