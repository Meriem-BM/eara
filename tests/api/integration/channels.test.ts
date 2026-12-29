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

// Telegram end to end: webhook → channel adapter → memory → Postgres, with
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

/** Which linked chats would pass to the owner when the member who linked them leaves. */
const shared = async () => {
  const rows = await admin
    .selectFrom('connections')
    .select(['external_ref', 'shared'])
    .where('workspace_id', '=', W)
    .execute();
  return Object.fromEntries(rows.map((row) => [row.external_ref, row.shared]));
};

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

/** A message Telegram sends again, since the first try failed before its reply was queued. */
const sendAgain = async (message: Record<string, unknown>) => {
  await sql`ALTER TABLE jobs ADD CONSTRAINT no_replies
    CHECK (kind <> 'telegram_reply') NOT VALID`.execute(admin);
  try {
    expect((await send(message)).status).toBe(500);
  } finally {
    await sql`ALTER TABLE jobs DROP CONSTRAINT no_replies`.execute(admin);
  }
  updateId -= 1;
  await send(message);
};

/** Someone's reaction on a message in the 1:1 chat, as Telegram sends it. */
const react = async (messageId: number, emoji: string) => {
  updateId += 1;
  await api.request('/channels/telegram/webhook', {
    method: 'POST',
    headers: { 'x-telegram-bot-api-secret-token': channels.telegramSecret },
    body: JSON.stringify({
      update_id: updateId,
      message_reaction: {
        chat: DM,
        message_id: messageId,
        user: SARA_TG,
        date: 1_796_115_700,
        old_reaction: [],
        new_reaction: [{ type: 'emoji', emoji }],
      },
    }),
  });
  await channels.settle();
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
      text: expect.stringMatching(/^Hi! I'm Eara, .*Fernway/),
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

  it('tells someone who found the bot by name where to connect, and keeps nothing', async () => {
    for (const text of ['/start', 'hello', '/onboard']) {
      channels.sent.length = 0;
      await send({ chat: DM, from: SARA_TG, text });
      expect(channels.sent.map((sent) => sent.text)).toEqual([
        expect.stringContaining('https://app.eara.test/home/channels'),
      ]);
    }
    await send({ chat: GROUP, from: SARA_TG, text: 'hello' });
    expect(channels.sent).toHaveLength(1);
    expect(await buffered()).toEqual([]);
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
    expect(channels.sent.at(-1)?.text).toBe("I don't have anything on that yet.");
    const asked = await admin
      .selectFrom('agent_runs')
      .select(['person_id', 'origin', 'question'])
      .where('workspace_id', '=', W)
      .execute();
    expect(asked).toEqual([
      { person_id: people.sara, origin: 'telegram', question: 'when is the offsite?' },
    ]);
  });

  it("tells the asker they reached the day's limit, once, instead of trying again", async () => {
    api = app({ limits: { perPerson: 0 } });
    await linkSaraDm();
    channels.sent.length = 0;
    await send({ chat: DM, from: SARA_TG, text: '/ask when is the offsite?' });
    await channels.settle({ untilGivenUp: true });
    expect(channels.sent.map(({ text }) => text)).toEqual([
      "You've asked me all you can today. Ask me again after midnight UTC.",
    ]);
  });

  it('tells the asker when every try to answer failed, rather than nothing', async () => {
    await linkSaraDm();
    models.agent = () => {
      throw new EaraError('model_output_invalid', 'junk');
    };
    await send({ chat: DM, from: SARA_TG, text: '/ask when is the offsite?' });
    expect(channels.sent.at(-1)?.text).not.toMatch(/again/);
    await channels.settle({ untilGivenUp: true });
    expect(channels.sent.at(-1)?.text).toBe(
      "I couldn't answer that just now. Please ask me again.",
    );
  });

  it('answers a tag in a group privately, so nobody there reads what only the asker may see', async () => {
    api = app({ agent: [[{ name: 'reply', input: { text: 'You are leaving in March.' } }]] });
    await linkSaraDm();
    await send({ chat: GROUP, from: SARA_TG, text: `/link ${codeFor(people.sara)}` });
    for (const text of ['@earatestbot when am I leaving?', '/ask when am I leaving?']) {
      await send({ chat: GROUP, from: SARA_TG, text });
      expect(channels.sent.slice(-2)).toMatchObject([
        { chatId: '1001', text: 'You are leaving in March.' },
        { chatId: '-5001', text: "I've sent you my answer in a direct message." },
      ]);
    }
    const asked = await admin
      .selectFrom('agent_runs')
      .select(['person_id', 'question'])
      .where('workspace_id', '=', W)
      .execute();
    const run = { person_id: people.sara, question: 'when am I leaving?' };
    expect(asked).toEqual([run, run]);
  });

  it('in a group, tells someone it does not know where to connect, and is quiet when not tagged', async () => {
    await linkSaraDm();
    await send({ chat: GROUP, from: SARA_TG, text: `/link ${codeFor(people.sara)}` });
    channels.sent.length = 0;
    const stranger = { id: 2002, is_bot: false, first_name: 'Noor' };
    await send({ chat: GROUP, from: stranger, text: 'When is the offsite?' });
    await send({ chat: GROUP, from: stranger, text: 'Ask @EaraTestBotFan or a@EaraTestBot.com' });
    expect(channels.sent).toEqual([]);
    await send({ chat: GROUP, from: stranger, text: '@EaraTestBot when is the offsite?' });
    expect(channels.sent).toMatchObject([
      { chatId: '-5001', text: expect.stringContaining('https://app.eara.test/home/channels') },
    ]);
  });

  it("a private chat is its member's alone; only a channel others write in is the team's", async () => {
    await linkSaraDm();
    await send({ chat: GROUP, from: SARA_TG, text: `/link ${codeFor(people.sara)}` });
    expect(await shared()).toEqual({ '1001': false, '-5001': true });
  });

  describe('the agent in a private chat', () => {
    const runs = () =>
      admin
        .selectFrom('agent_runs')
        .select(['origin', 'outcome'])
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
      expect(await runs()).toEqual([{ origin: 'telegram', outcome: 'insufficient_evidence' }]);
    });

    it('answers a note too, even when the model tries to stay silent', async () => {
      const text = "Got it, the venue is set for the 12th. I'll keep that in mind.";
      api = app({
        agent: [[{ name: 'no_reply', input: {} }], [{ name: 'reply', input: { text } }]],
      });
      await linkSaraDm();

      await send({ chat: DM, from: SARA_TG, text: 'Ana confirmed the venue for the 12th.' });

      expect(channels.sent.at(-1)).toMatchObject({ chatId: '1001', text });
      expect(await buffered()).toHaveLength(1);
      expect(await runs()).toEqual([{ origin: 'telegram', outcome: 'answered' }]);
    });

    it('starts no run for a chat nobody linked', async () => {
      api = app({ agent: [[{ name: 'reply', input: { text: 'Hi!' } }]] });

      await send({ chat: DM, from: SARA_TG, text: 'what did I promise Ana?' });

      expect(await runs()).toEqual([]);
    });

    it("puts the asker's 👍 or 👎 on the run behind the reply, and nothing for other messages", async () => {
      api = app({ agent: [[{ name: 'reply', input: { text: 'Hi Sara! What can I do?' } }]] });
      await linkSaraDm();
      await send({ chat: DM, from: SARA_TG, text: '/ask hello?' });
      // The fake Telegram numbers what it sends 1, 2, 3…
      const replyId = channels.sent.length;
      const [run] = await admin
        .selectFrom('agent_runs')
        .select('id')
        .where('workspace_id', '=', W)
        .execute();

      await react(replyId, '👍');
      await react(replyId, '👎🏽');
      await react(replyId - 1, '👍');
      await react(replyId, '🎉');

      expect(channels.feedback).toEqual([
        { runId: run?.id, helpful: true },
        { runId: run?.id, helpful: false },
      ]);
    });

    it('sends the reply it already has when sending failed, without asking the model again', async () => {
      // One model turn is all there is: asking again would fail.
      api = app({ agent: [[{ name: 'reply', input: { text: 'Hi Sara! What can I do?' } }]] });
      await linkSaraDm();
      channels.failSends = 1;

      await send({ chat: DM, from: SARA_TG, text: '/ask hello?' });
      await channels.settle({ untilGivenUp: true });

      expect(channels.sent.at(-1)?.text).toContain('Hi Sara! What can I do?');
      const runs = await admin
        .selectFrom('agent_runs')
        .select('id')
        .where('workspace_id', '=', W)
        .execute();
      expect(runs).toHaveLength(1);
    });

    it('answers a message that was kept before its reply could be queued', async () => {
      api = app({ agent: [[{ name: 'reply', input: { text: 'Hi Sara! What can I do?' } }]] });
      await linkSaraDm();
      await sendAgain({ chat: DM, from: SARA_TG, text: 'hello?' });
      expect(channels.sent.at(-1)?.text).toContain('Hi Sara! What can I do?');
      expect(await buffered()).toHaveLength(1);
    });

    it('still tells the group it answered privately when that failed at first', async () => {
      api = app({ agent: [[{ name: 'reply', input: { text: 'In March.' } }]] });
      await linkSaraDm();
      await send({ chat: GROUP, from: SARA_TG, text: `/link ${codeFor(people.sara)}` });
      const before = channels.sent.length;
      channels.failSendTo = '-5001';
      await send({ chat: GROUP, from: SARA_TG, text: '/ask when am I leaving?' });
      await channels.settle({ untilGivenUp: true });
      expect(channels.sent.slice(before).map(({ chatId }) => chatId)).toEqual(['1001', '-5001']);
    });

    it('sends a reply once, even when saving which message it went out as fails', async () => {
      api = app({ agent: [[{ name: 'reply', input: { text: 'Hi Sara! What can I do?' } }]] });
      await linkSaraDm();
      const before = channels.sent.length;
      channels.failReplyRecords = 1;

      await send({ chat: DM, from: SARA_TG, text: '/ask hello?' });
      await channels.settle({ untilGivenUp: true });

      expect(channels.sent).toHaveLength(before + 1);
      const runs = await admin
        .selectFrom('agent_runs')
        .select('reply_ref')
        .where('workspace_id', '=', W)
        .execute();
      expect(runs).toEqual([{ reply_ref: `telegram:1001:${channels.sent.length}` }]);
    });
  });

  describe('the onboarding interview', () => {
    const runs = () =>
      admin.selectFrom('agent_runs').select('id').where('workspace_id', '=', W).execute();

    it('stores each answer as company knowledge and asks the next question, starting no run', async () => {
      api = app({ agent: [[{ name: 'reply', input: { text: 'Hi!' } }]] });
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

    it('asks the next question when an answer was kept but its reply was not queued', async () => {
      await linkSaraDm();
      await send({ chat: DM, from: SARA_TG, text: '/onboard' });
      await sendAgain({ chat: DM, from: SARA_TG, text: 'We run a ferry.' });
      expect(channels.sent.at(-1)?.text).toBe(`2/6. ${INTERVIEW.questions[1]}`);
      expect(await buffered()).toHaveLength(1);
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
