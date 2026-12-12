import { signLinkCode, verifyLinkCode } from '@eara/channels';
import {
  type Api,
  admin,
  app,
  channels,
  closeDatabases,
  headers,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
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
