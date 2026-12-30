import { createHmac } from 'node:crypto';
import { createPgJobQueue } from '@eara/storage';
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

/** Something this member had noted in the meeting, as Eara keeps it. */
async function noted(personId: string, request: string, canDo: boolean) {
  const [runId, id] = [crypto.randomUUID(), crypto.randomUUID()];
  const row = {
    workspace_id: W,
    person_id: personId,
    created_at: new Date('2026-12-08T09:00:00Z'),
  };
  await admin
    .insertInto('agent_runs')
    .values({
      ...row,
      id: runId,
      surface: 'voice',
      origin: 'voice',
      channel_ref: `${meetings.botId}:2:1`,
      status: 'completed',
      question: '',
      model: 'agent@fake',
    })
    .execute();
  await admin
    .insertInto('agent_operations')
    .values({
      ...row,
      id,
      run_id: runId,
      tool: 'note_for_later',
      input: JSON.stringify({ request, canDo }),
      description: request,
      status: 'applied',
      expires_at: new Date('2026-12-09T09:00:00Z'),
    })
    .execute();
}

const linkTelegram = (personId: string, chatId: string, shared = false) =>
  admin
    .insertInto('connections')
    .values({
      workspace_id: W,
      channel: 'telegram',
      owner_id: personId,
      external_ref: chatId,
      shared,
      // The newest link is the one Eara writes in.
      created_at: new Date(shared ? '2026-12-07T10:00:00Z' : '2026-12-06T10:00:00Z'),
    })
    .execute();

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

  it('writes each of them an email of their own, and sends the list when that fails', async () => {
    models.extracted = [said({ quote: 'Launch moves.', speaker: 'Sara Lindqvist' })];
    models.recap = ({ call, reader }) => ({
      subject: 'Launch moves',
      opening: call.lines.map(({ text }) => text).join(' '),
      yours: reader.startsWith('Lina') ? ['Tell Northbay.'] : [],
      others: null,
      open: null,
    });
    meetings.silent = ['Lina Haddad'];
    await webhook(transcriptDone(await join()));
    await channels.settle();
    meetings.silent = [];
    const sentTo = (address: string) => mail.outbox.find(({ to }) => to[0] === address);
    expect(sentTo('api-sara@example.test')).toMatchObject({
      subject: 'Launch sync: Launch moves',
      text: expect.stringMatching(/^Hi Sara,\n\nLaunch moves\.\n\nIf I got/),
    });
    // Nobody said Northbay.
    expect(sentTo('api-lina@example.test')?.subject).toBe('Notes from Launch sync');
  });

  it('counts someone who was there and never spoke, and nobody who was not', async () => {
    models.extracted = [said({ quote: 'Launch moves.', speaker: 'Sara Lindqvist' })];
    meetings.silent = ['Lina Haddad'];
    await webhook(transcriptDone(await join()));
    await channels.settle();
    meetings.silent = [];
    expect(mail.outbox.map(({ to }) => to[0]).toSorted()).toEqual([
      'api-lina@example.test',
      'api-sara@example.test',
    ]);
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

describe('what people had noted in a meeting', () => {
  it('reaches each of them privately, with only their own', async () => {
    await linkTelegram(people.sara, '111');
    await linkTelegram(people.sara, '-999', true);
    await noted(people.sara, 'Ask Dana for the contract', false);
    await noted(people.lina, 'Book a call with Fernway', true);
    const botId = await join();
    await webhook(transcriptDone(botId));
    await webhook(transcriptDone(botId));
    await channels.settle({ untilGivenUp: true });

    expect(channels.sent.map(({ chatId }) => chatId)).toEqual(['111']);
    expect(channels.sent[0]?.text).toContain('Ask Dana for the contract');
    expect(channels.sent[0]?.text).not.toContain('Fernway');
    // Lina linked no chat.
    expect(mail.outbox.map(({ to }) => to)).toEqual([['api-lina@example.test']]);
    expect(mail.outbox[0]?.text).toContain('Book a call with Fernway');
    expect(mail.outbox[0]?.text).not.toContain('Dana');
  });

  it('is started on in their chat when Eara can do it, once they were told', async () => {
    await linkTelegram(people.sara, '111');
    await noted(people.sara, 'Find when we launch', true);
    models.agent = () => [{ name: 'reply', input: { text: 'Which launch do you mean?' } }];
    channels.failSends = 1;
    await webhook(transcriptDone(await join()));
    await channels.settle({ untilGivenUp: true });
    expect(channels.sent.map(({ text }) => text.split('\n')[0])).toEqual([
      "Here's what you asked me to note in Launch sync.",
      'Which launch do you mean?',
    ]);
  });

  it('never answers something else Eara had asked them in that chat', async () => {
    await linkTelegram(people.sara, '111');
    await noted(people.sara, 'Find when we launch', true);
    const asking = {
      workspace_id: W,
      person_id: people.sara,
      surface: 'chat',
      origin: 'telegram',
      channel_ref: '111',
      model: 'agent@fake',
    };
    await admin
      .insertInto('agent_runs')
      .values({
        ...asking,
        id: crypto.randomUUID(),
        status: 'waiting_for_input',
        outcome: 'needs_clarification',
        question: 'Book a call with Fernway',
        created_at: new Date('2026-12-08T09:30:00Z'),
      })
      .execute();
    models.agent = () => [{ name: 'reply', input: { text: 'On Friday.' } }];
    await webhook(transcriptDone(await join()));
    await channels.settle({ untilGivenUp: true });
    const runs = await admin
      .selectFrom('agent_runs')
      .select('question')
      .where('workspace_id', '=', W)
      .where('channel_ref', '=', '111')
      .orderBy('created_at', 'desc')
      .execute();
    expect(runs.map(({ question }) => question.split('\n').at(-1))).toEqual([
      '- Find when we launch',
      'Book a call with Fernway',
    ]);
  });

  it('goes by email when their chat does not take it, and promises nothing it will not do', async () => {
    await linkTelegram(people.sara, '111');
    await noted(people.sara, 'Find when we launch', true);
    await webhook(transcriptDone(await join()));
    channels.failSends = 1_000;
    await channels.settle({ untilGivenUp: true });
    channels.failSends = 0;
    expect(mail.outbox.map(({ to, subject }) => [to, subject])).toEqual([
      [['api-sara@example.test'], 'Your notes from Launch sync'],
    ]);
    expect(mail.outbox[0]?.text).toContain('Find when we launch');
    expect(mail.outbox[0]?.text).not.toContain('starting on this now');
  });

  it('includes what was asked with the last words, and noted once the transcript was ready', async () => {
    await linkTelegram(people.sara, '111');
    await webhook(transcriptDone(await join()));
    await channels.settle();
    await noted(people.sara, 'Ask Dana for the contract', false);
    await channels.settle({ untilGivenUp: true });
    expect(channels.sent.map(({ text }) => text)).toEqual([
      expect.stringContaining('Ask Dana for the contract'),
    ]);
  });

  it('reaches them when the transcript never comes, and once when it still does', async () => {
    await linkTelegram(people.sara, '111');
    await noted(people.sara, 'Ask Dana for the contract', false);
    const botId = await join();
    await webhook(botLeft('bot.fatal', 'bot_errored'));
    await channels.settle({ untilGivenUp: true });
    expect(channels.sent).toHaveLength(1);
    await webhook(transcriptDone(botId));
    await channels.settle({ untilGivenUp: true });
    expect(channels.sent).toHaveLength(1);
  });

  it('says so by email when it told them it would start, and could not', async () => {
    await linkTelegram(people.sara, '111');
    await noted(people.sara, 'Find when we launch', true);
    models.agent = () => {
      channels.failSends = 1_000;
      return [{ name: 'reply', input: { text: 'On Friday.' } }];
    };
    await webhook(transcriptDone(await join()));
    await channels.settle({ untilGivenUp: true });
    channels.failSends = 0;
    expect(channels.sent).toHaveLength(1);
    expect(mail.outbox).toHaveLength(1);
    expect(mail.outbox[0]?.text).toContain("couldn't");
    expect(mail.outbox[0]?.text).toContain('Find when we launch');
  });
});

describe('a message to a teammate from a meeting', () => {
  /** As the voice app hands it on after a yes. */
  const send = (to: string) =>
    createPgJobQueue(admin, { uuid: () => crypto.randomUUID() }).enqueue(
      {
        kind: 'teammate_message',
        dedupeKey: 'operation-1',
        workspaceId: W,
        payload: {
          scope: { workspaceId: W, personId: people.sara },
          to,
          text: 'The launch moved.',
          meeting: 'Launch sync',
        },
      },
      new Date('2026-12-08T10:00:00Z'),
    );

  it('says who asked and where, in their private chat', async () => {
    await linkTelegram(people.lina, '222');
    await send(people.lina);
    await channels.settle();
    expect(channels.sent).toEqual([
      {
        chatId: '222',
        text: 'Sara Lindqvist asked me to pass this on, in Launch sync:\n\n“The launch moved.”',
      },
    ]);
  });

  it('tells who asked when it could not reach them at all', async () => {
    await linkTelegram(people.sara, '111');
    await send(people.lina);
    mail.failSends = 1_000;
    await channels.settle({ untilGivenUp: true });
    mail.failSends = 0;
    expect(channels.sent.map(({ chatId }) => chatId)).toEqual(['111']);
    expect(channels.sent[0]?.text).toContain("couldn't reach Lina Haddad");
  });

  it('goes by email when their chat does not take it, or they have none', async () => {
    await linkTelegram(people.lina, '222');
    await send(people.lina);
    channels.failSends = 1_000;
    await channels.settle({ untilGivenUp: true });
    channels.failSends = 0;
    expect(channels.sent).toEqual([]);
    expect(mail.outbox.map(({ to, subject }) => [to, subject])).toEqual([
      [['api-lina@example.test'], 'From Sara Lindqvist, in Launch sync'],
    ]);
  });
});
