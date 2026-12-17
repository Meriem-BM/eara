import { INTERVIEW, signLinkCode, verifyLinkCode } from '@eara/channels';
import { EaraError } from '@eara/core';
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
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

// Email and Telegram end to end: webhook → channel adapter → memory → Postgres, with
// RLS on. Telegram's replies are captured instead of sent.

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  api = app();
});
afterAll(closeDatabases);

const buffered = () =>
  admin
    .selectFrom('inbound_messages')
    .select(['channel', 'thread_external_id', 'payload'])
    .where('workspace_id', '=', W)
    .orderBy('received_at')
    .execute();
const links = () =>
  admin
    .selectFrom('connections')
    .select(['channel', 'external_ref', 'owner_id', 'status'])
    .where('workspace_id', '=', W)
    .execute();

// ---- email ------------------------------------------------------------------

const email = (to: string, size = 0) =>
  [
    'Authentication-Results: mx.eara.test; dkim=pass header.d=example.test',
    'From: Sara Lindqvist <api-sara@example.test>',
    `To: ${to}`,
    'Subject: Budget review',
    'Date: Tue, 01 Dec 2026 09:00:00 +0000',
    'Message-ID: <budget-1@example.test>',
    '',
    `Budget review moves to Tuesday.${'x'.repeat(size)}`,
  ].join('\r\n');

const deliver = (raw: string, recipient: string, secret = channels.inboundSecret) =>
  api.request('/channels/email/inbound', {
    method: 'POST',
    headers: {
      'x-inbound-secret': secret,
      'x-envelope-to': recipient,
      'content-type': 'message/rfc822',
    },
    body: raw,
  });

const newAddress = async () => {
  const response = await api.request('/channels/email/address', {
    method: 'POST',
    headers: await headers(people.sara),
  });
  expect(response.status).toBe(200);
  return z.object({ address: z.string() }).parse(await response.json()).address;
};

describe('email forwarding', () => {
  it('gives a member a private address, and buffers what is sent to it', async () => {
    const address = await newAddress();
    expect(address).toMatch(/^memory\+[a-z2-7]{26}@in\.eara\.test$/);
    expect((await deliver(email(address), address)).status).toBe(200);
    expect(await buffered()).toMatchObject([
      { channel: 'email', thread_external_id: '<budget-1@example.test>' },
    ]);
  });

  it('refuses a delivery without our inbound secret', async () => {
    const address = await newAddress();
    expect((await deliver(email(address), address, 'wrong')).status).toBe(401);
    expect(await buffered()).toEqual([]);
  });

  it('accepts and drops mail for an address nobody has, so addresses cannot be probed', async () => {
    const unknown = 'memory+aaaaaaaaaaaaaaaaaaaaaaaaaa@in.eara.test';
    expect((await deliver(email(unknown), unknown)).status).toBe(200);
    expect(await buffered()).toEqual([]);
  });

  it('refuses mail over 10 MB', async () => {
    const address = await newAddress();
    expect((await deliver(email(address, 10 * 1024 * 1024), address)).status).toBe(413);
  });
});

// ---- telegram ---------------------------------------------------------------

const SARA_TG = { id: 1001, is_bot: false, first_name: 'Sara', last_name: 'Lindqvist' };
const DM = { id: 1001, type: 'private' };
const GROUP = { id: -5001, type: 'supergroup', title: 'Fernway team' };

let updateId = 0;
const send = async (
  message: Record<string, unknown>,
  secret = channels.telegramSecret,
  messageId = updateId + 1,
) => {
  updateId += 1;
  const response = await api.request('/channels/telegram/webhook', {
    method: 'POST',
    headers: { 'x-telegram-bot-api-secret-token': secret, 'content-type': 'application/json' },
    body: JSON.stringify({
      update_id: updateId,
      message: { message_id: messageId, date: 1_796_115_600, ...message },
    }),
  });
  await channels.settle();
  return response;
};

const codeFor = (personId: string) =>
  signLinkCode({ workspaceId: W, personId }, channels.linkSecret, new Date('2026-12-08T10:00:00Z'));

const linkSaraDm = () => send({ chat: DM, from: SARA_TG, text: `/start ${codeFor(people.sara)}` });

describe('telegram', () => {
  it('refuses an update without our webhook secret', async () => {
    expect((await send({ chat: DM, from: SARA_TG, text: 'hi' }, 'wrong')).status).toBe(401);
  });

  it('links a 1:1 chat from a code, and says so', async () => {
    expect((await linkSaraDm()).status).toBe(200);
    expect(await links()).toEqual([
      { channel: 'telegram', external_ref: '1001', owner_id: people.sara, status: 'active' },
    ]);
    expect(channels.sent.at(-1)).toMatchObject({
      chatId: '1001',
      text: expect.stringMatching(/linked/i),
    });
  });

  it('turns down an expired code', async () => {
    const old = signLinkCode(
      { workspaceId: W, personId: people.sara },
      channels.linkSecret,
      new Date('2026-12-08T09:00:00Z'),
    );
    await send({ chat: DM, from: SARA_TG, text: `/start ${old}` });
    expect(await links()).toEqual([]);
    expect(channels.sent.at(-1)?.text).toMatch(/expired/i);
  });

  it('buffers notes in a linked 1:1 chat, once each, for its owner only', async () => {
    await linkSaraDm();
    const note = { chat: DM, from: SARA_TG, text: 'I owe Ana the deck by Friday.' };
    await send(note, channels.telegramSecret, 50);
    await send(note, channels.telegramSecret, 50);
    const rows = await buffered();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).toMatchObject({
      audience: [{ name: 'Sara Lindqvist', handles: [{ kind: 'telegram', value: '1001' }] }],
      message: { externalId: '1001:50', text: 'I owe Ana the deck by Friday.' },
    });
  });

  it('ignores chats nobody linked', async () => {
    expect((await send({ chat: DM, from: SARA_TG, text: 'hello?' })).status).toBe(200);
    expect(await buffered()).toEqual([]);
  });

  it('answers /ask in a 1:1 chat as its owner', async () => {
    await linkSaraDm();
    await send({ chat: DM, from: SARA_TG, text: '/ask when is the offsite?' });
    expect(channels.sent.at(-1)?.text).toMatch(/don't know/i);
    const asked = await admin
      .selectFrom('answers')
      .select(['asker_id', 'surface', 'question'])
      .where('workspace_id', '=', W)
      .execute();
    expect(asked).toEqual([
      { asker_id: people.sara, surface: 'telegram', question: 'when is the offsite?' },
    ]);
  });

  it('tells the asker when every try to answer failed, rather than nothing', async () => {
    await linkSaraDm();
    models.plan = () => {
      throw new EaraError('model_output_invalid', 'junk');
    };
    await send({ chat: DM, from: SARA_TG, text: '/ask when is the offsite?' });
    expect(channels.sent.at(-1)?.text).not.toMatch(/again/);
    await channels.settle({ untilGivenUp: true });
    expect(channels.sent.at(-1)?.text).toBe(
      "I couldn't answer that just now. Please ask me again.",
    );
  });

  it('never answers in a group, where everyone would read what only the asker may see', async () => {
    await linkSaraDm();
    await send({ chat: DM, from: SARA_TG, text: 'My notes: I am leaving in March.' });
    await send({ chat: GROUP, from: SARA_TG, text: `/link ${codeFor(people.sara)}` });
    await send({ chat: GROUP, from: SARA_TG, text: '/ask when am I leaving?' });
    expect(channels.sent.at(-1)).toMatchObject({
      chatId: '-5001',
      text: expect.stringMatching(/private chat/i),
    });
    expect(
      await admin.selectFrom('answers').select('id').where('workspace_id', '=', W).execute(),
    ).toEqual([]);
  });

  describe('with the agent on', () => {
    const runs = () =>
      admin
        .selectFrom('agent_runs')
        .select(['origin', 'status'])
        .where('workspace_id', '=', W)
        .execute();

    it('answers a plain message in a linked 1:1 chat, and still keeps it as a note', async () => {
      api = app({
        agent: [[{ name: 'answer', input: { answer: '', abstained: true, citations: [] } }]],
      });
      await linkSaraDm();

      await send({ chat: DM, from: SARA_TG, text: 'what did I promise Ana?' });

      expect(await buffered()).toHaveLength(1);
      expect(channels.sent.at(-1)).toMatchObject({
        chatId: '1001',
        text: expect.stringMatching(/don't/i),
      });
      expect(await runs()).toEqual([{ origin: 'telegram', status: 'abstained' }]);
    });

    it('sends nothing when the agent finds the message is only a note', async () => {
      api = app({ agent: [[{ name: 'no_reply', input: {} }]] });
      await linkSaraDm();
      const repliesBefore = channels.sent.length;

      await send({ chat: DM, from: SARA_TG, text: 'Ana confirmed the venue for the 12th.' });

      expect(channels.sent).toHaveLength(repliesBefore);
      expect(await runs()).toEqual([{ origin: 'telegram', status: 'no_reply' }]);
    });

    it('starts no run for a chat nobody linked', async () => {
      api = app({ agent: [[{ name: 'no_reply', input: {} }]] });

      await send({ chat: DM, from: SARA_TG, text: 'what did I promise Ana?' });

      expect(await runs()).toEqual([]);
    });
  });

  describe('the onboarding interview', () => {
    const runs = () =>
      admin.selectFrom('agent_runs').select('id').where('workspace_id', '=', W).execute();

    it('stores each answer as company knowledge and asks the next question, without the agent', async () => {
      api = app({ agent: [[{ name: 'no_reply', input: {} }]] });
      await linkSaraDm();

      await send({ chat: DM, from: SARA_TG, text: '/onboard' });
      expect(channels.sent.at(-1)?.text).toMatch(/shared with everyone at Fernway[\s\S]*1\/6\./);
      await send({ chat: DM, from: SARA_TG, text: 'We build payroll software for small firms.' });

      expect(channels.sent.at(-1)?.text).toMatch(/^2\/6\. Who are your customers/);
      const [row] = await buffered();
      expect(row).toMatchObject({
        thread_external_id: `interview:${W}`,
        payload: {
          sharedWithCompany: true,
          message: {
            text: 'Q: What does the company do, in a few sentences?\nA: We build payroll software for small firms.',
          },
        },
      });
      expect(await runs()).toEqual([]);
    });

    it('after /stop, a message goes back to being a private note', async () => {
      await linkSaraDm();
      await send({ chat: DM, from: SARA_TG, text: '/onboard' });
      await send({ chat: DM, from: SARA_TG, text: '/stop' });
      expect(channels.sent.at(-1)?.text).toMatch(/Paused/);

      await send({ chat: DM, from: SARA_TG, text: 'I might leave in March.' });

      const [row] = await buffered();
      expect(row?.thread_external_id).toBe('1001');
      expect(row?.payload).not.toHaveProperty('sharedWithCompany');
    });

    it('an answer sent again after a failure still moves the interview on', async () => {
      await linkSaraDm();
      await send({ chat: DM, from: SARA_TG, text: '/onboard' });
      const answer = { chat: DM, from: SARA_TG, text: 'We run a ferry.', message_id: 900 };

      // The database refuses the next step, once.
      await sql`ALTER TABLE assistants ADD CONSTRAINT no_next_step
        CHECK (interview_step < 1) NOT VALID`.execute(admin);
      try {
        expect((await send(answer)).status).toBe(500);
      } finally {
        await sql`ALTER TABLE assistants DROP CONSTRAINT no_next_step`.execute(admin);
      }
      await send(answer);
      await channels.settle();

      expect(channels.sent.at(-1)?.text).toBe(`2/6. ${INTERVIEW.questions[1]}`);
      expect(await buffered()).toHaveLength(1);
    });
  });

  it('gives a signed-in member a link to open the bot with', async () => {
    const response = await api.request('/channels/telegram/link', {
      method: 'POST',
      headers: await headers(people.sara),
    });
    const { url } = z.object({ url: z.string() }).parse(await response.json());
    const code = new URL(url).searchParams.get('start') ?? '';
    expect(url.startsWith(`https://t.me/${channels.botUsername}?start=`)).toBe(true);
    expect(verifyLinkCode(code, channels.linkSecret, new Date('2026-12-08T10:05:00Z'))).toEqual({
      workspaceId: W,
      personId: people.sara,
    });
  });
});
