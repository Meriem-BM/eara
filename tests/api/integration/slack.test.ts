import { createHmac } from 'node:crypto';
import { EaraError } from '@eara/core';
import { meeting, said } from '@support/fixtures/conversations.ts';
import {
  type Api,
  admin,
  app,
  channels,
  closeDatabases,
  headers,
  ingest,
  models,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { citing } from '@support/mocks/models.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { slack } from '@support/mocks/services/slack.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// The company's Slack end to end: the owner adds it, Slack's webhook → the worker →
// memory and Postgres → what Eara posts back.

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  slack.users = {
    U_SARA: { name: 'Sara Lindqvist', email: 'API-Sara@example.test' },
    U_LINA: { name: 'Lina Haddad', email: 'api-lina@example.test' },
    U_GUEST: { name: 'A guest', email: 'guest@client.test' },
  };
  api = app();
});
afterAll(closeDatabases);

/** Adds the Slack as the owner would: Slack's consent screen, then its redirect back. */
async function addSlack(as = people.sara) {
  const started = await api.request('/slack/start', { method: 'POST', headers: await headers(as) });
  if (started.status !== 200) return started;
  const { url } = (await started.json()) as { url: string };
  const state = new URL(url).searchParams.get('state') ?? '';
  return api.request('/slack/connect', {
    method: 'POST',
    headers: await headers(as),
    body: JSON.stringify({ code: 'good-code', state }),
  });
}

let eventId = 0;
async function post(body: object, secret = slack.signingSecret) {
  const raw = JSON.stringify(body);
  const timestamp = String(Math.floor(new Date('2026-12-08T10:00:00Z').getTime() / 1000));
  const signature = `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${raw}`).digest('hex')}`;
  const response = await api.request('/channels/slack/events', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-slack-request-timestamp': timestamp,
      'x-slack-signature': signature,
    },
    body: raw,
  });
  await channels.settle();
  return response;
}

const say = (user: string, text: string, where: { channel: string; type: string }) => {
  eventId += 1;
  return post({
    type: 'event_callback',
    team_id: 'T1',
    event_id: `Ev${eventId}`,
    event: {
      type: 'message',
      user,
      text,
      channel: where.channel,
      channel_type: where.type,
      ts: `1796115600.00${eventId}`,
    },
  });
};
const reactTo = (user: string, reaction: string, channel: string, ts: string) => {
  eventId += 1;
  return post({
    type: 'event_callback',
    team_id: 'T1',
    event_id: `Ev${eventId}`,
    event: { type: 'reaction_added', user, reaction, item: { type: 'message', channel, ts } },
  });
};
const DM = { channel: 'D1', type: 'im' };
const GENERAL = { channel: 'C1', type: 'channel' };

const buffered = () =>
  admin
    .selectFrom('inbound_messages')
    .select(['channel', 'thread_external_id'])
    .where('workspace_id', '=', W)
    .execute();

/** Sara's own note, which Lina may not see. */
async function saraKnowsTheBudget() {
  models.extracted = [said({ quote: 'The budget is 40k.', speaker: 'Sara Lindqvist' })];
  await ingest(
    people.sara,
    meeting('solo', [{ name: 'Sara Lindqvist' }], [['Sara Lindqvist', 'The budget is 40k.']]),
  );
  models.extracted = [];
  models.agent = citing('40k.', 'The budget is 40k.');
}

describe('adding Slack', () => {
  it('only the owner adds it, and removing it takes the access back', async () => {
    expect((await addSlack(people.lina)).status).toBe(403);
    const added = await addSlack();
    expect(await added.json()).toEqual({ teamId: 'T1', teamName: 'Fernway' });

    const removed = await api.request('/slack', {
      method: 'DELETE',
      headers: await headers(people.sara),
    });
    expect(removed.status).toBe(204);
    expect(slack.revoked).toEqual(['xoxb-test']);
  });
});

/** Which linked chats would pass to the owner when the member who linked them leaves. */
const shared = async () => {
  const rows = await admin
    .selectFrom('connections')
    .select(['external_ref', 'shared'])
    .where('workspace_id', '=', W)
    .execute();
  return Object.fromEntries(rows.map((row) => [row.external_ref, row.shared]));
};

it('greets whoever added it in a direct message, once', async () => {
  await addSlack();
  await addSlack();
  await channels.settle();
  expect(slack.posts).toEqual([
    { channel: 'D-U_SARA', text: expect.stringMatching(/^Hi! I'm Eara, .*Fernway/) },
  ]);
});

describe('messages in Slack', () => {
  beforeEach(async () => {
    await addSlack();
    await channels.settle();
    slack.posts.length = 0;
  });

  it('refuses a request Slack did not sign, and answers its URL check', async () => {
    expect((await say('U_SARA', 'hi', DM)).status).toBe(200);
    expect((await post({ type: 'url_verification', challenge: 'c-1' }, 'wrong')).status).toBe(401);
    const check = await post({ type: 'url_verification', challenge: 'c-1' });
    expect(await check.json()).toEqual({ challenge: 'c-1' });
  });

  it('keeps a member’s direct message and answers them there', async () => {
    await saraKnowsTheBudget();
    await say('U_SARA', 'What is the budget?', DM);

    expect(await buffered()).toEqual([{ channel: 'slack', thread_external_id: 'T1:D1' }]);
    expect(slack.posts).toEqual([{ channel: 'D1', text: expect.stringMatching(/^40k\./) }]);
  });

  it("takes the asker's 👍 or 👎 on its reply as feedback on that run, and no one else's", async () => {
    api = app({ agent: [[{ name: 'reply', input: { text: 'Hi Sara!' } }]] });
    await say('U_SARA', 'hello?', DM);
    const [run] = await admin
      .selectFrom('agent_runs')
      .select('id')
      .where('workspace_id', '=', W)
      .execute();
    // The fake Slack stamps each post with its number.
    const ts = `1796115700.00${slack.posts.length}`;

    await reactTo('U_LINA', 'thumbsup', DM.channel, ts);
    await reactTo('U_SARA', '-1::skin-tone-3', DM.channel, ts);
    await reactTo('U_SARA', 'tada', DM.channel, ts);

    expect(channels.feedback).toEqual([{ runId: run?.id, helpful: false }]);
  });

  it('keeps nothing from someone outside the company who writes to it', async () => {
    await say('U_GUEST', 'What is the budget?', DM);
    expect(await buffered()).toEqual([]);
    expect(slack.posts.map((posted) => posted.channel)).toEqual(['D1']);
  });

  it("a private chat is its member's alone; only a channel others write in is the team's", async () => {
    await say('U_SARA', 'The budget is 40k.', DM);
    await say('U_SARA', 'Launch is on Friday.', GENERAL);
    expect(await shared()).toEqual({ 'T1:D1': false, 'T1:C1': true });
  });

  it('remembers who a message names, not the code Slack writes for them', async () => {
    await say('U_SARA', '<@U_LINA> owns R&amp;D, right <@U0EARA>?', DM);

    const [kept] = await admin
      .selectFrom('inbound_messages')
      .select('payload')
      .where('workspace_id', '=', W)
      .execute();
    expect(kept?.payload).toMatchObject({
      message: { text: '@Lina Haddad owns R&D, right @Eara?' },
    });
  });

  it('files a channel under the company that has the Slack now, not one it was linked to before', async () => {
    const before = testUuid(0x4100_0);
    const member = testUuid(0x4100_1);
    const sara = await admin
      .selectFrom('workspaces')
      .select('owner_id')
      .where('id', '=', W)
      .executeTakeFirstOrThrow();
    await admin
      .insertInto('workspaces')
      .values({ ...sara, id: before, name: 'Before' })
      .execute();
    try {
      await admin
        .insertInto('people')
        .values({
          id: member,
          workspace_id: before,
          user_id: sara.owner_id,
          display_name: 'Sara',
          role: 'owner',
        })
        .execute();
      await admin
        .insertInto('connections')
        .values({
          workspace_id: before,
          owner_id: member,
          channel: 'slack',
          external_ref: 'T1:C1',
        })
        .execute();
      await say('U_SARA', 'Launch is on Friday.', GENERAL);
      expect(await buffered()).toHaveLength(1);
      const links = await admin
        .selectFrom('connections')
        .select('workspace_id')
        .where('external_ref', '=', 'T1:C1')
        .where('status', '=', 'active')
        .execute();
      expect(links).toEqual([{ workspace_id: W }]);
    } finally {
      await admin.deleteFrom('workspaces').where('id', '=', before).execute();
    }
  });

  it('keeps channel messages, and answers only a mention', async () => {
    slack.members.C1 = ['U_SARA', 'U0EARA'];
    await say('U_SARA', 'Launch is on Friday.', GENERAL);
    expect(slack.posts).toEqual([]);

    await say('U_SARA', '<@U0EARA> when is launch?', GENERAL);
    expect(slack.posts).toEqual([
      { channel: 'C1', text: expect.any(String), threadTs: expect.any(String) },
    ]);
    expect(await buffered()).toHaveLength(2);
  });

  it('answers a mention knowing the channel and what was just said there', async () => {
    let seen = '';
    api = app({
      agent: [
        (input) => {
          const first = input.messages[0];
          seen = first?.role === 'user' ? first.content : '';
          return [{ name: 'reply', input: { text: 'On it, Sara.' } }];
        },
      ],
    });
    slack.members.C1 = ['U_SARA', 'U_LINA', 'U0EARA'];
    slack.history.C1 = [
      { user: 'U0EARA', text: 'Morning!', ts: '1796115500.000002' },
      { user: 'U_LINA', text: 'Can someone draft the client update?', ts: '1796115500.000001' },
    ];

    await say('U_SARA', '<@U0EARA> can you take that?', GENERAL);

    expect(slack.posts.at(-1)).toMatchObject({ channel: 'C1', text: 'On it, Sara.' });
    const tagged = (tag: string) =>
      JSON.parse(seen.match(new RegExp(`<${tag}>\\n(.*)\\n</${tag}>`))?.[1] ?? 'null');
    expect(tagged('where')).toEqual({
      channel: 'slack',
      place: { kind: 'group', name: '#general' },
      readers: 2,
    });
    expect(tagged('recent_messages')).toMatchObject([
      { speaker: 'Lina Haddad', text: 'Can someone draft the client update?' },
      { speaker: 'You (the assistant)', text: 'Morning!' },
    ]);
    expect(tagged('message')).toBe('can you take that?');
  });

  it('says hello to a mention with nothing else in it', async () => {
    slack.members.C1 = ['U_SARA', 'U0EARA'];
    await say('U_SARA', '<@U0EARA>', GENERAL);
    expect(slack.posts).toEqual([
      { channel: 'C1', text: 'Hi! What can I do for you?', threadTs: expect.any(String) },
    ]);
  });

  it('never answers in a channel what a teammate there may not see', async () => {
    await saraKnowsTheBudget();
    slack.members.C1 = ['U_SARA', 'U_LINA', 'U0EARA'];
    await say('U_SARA', '<@U0EARA> what is the budget?', GENERAL);

    expect(slack.posts.map(({ channel, text }) => [channel, text.split('\n')[0]])).toEqual([
      ['D-U_SARA', '40k.'],
      ['C1', "I can't share that here; I've sent you what I know."],
    ]);
  });

  it('answers privately when someone outside the company is in the channel', async () => {
    slack.members.C1 = ['U_SARA', 'U_GUEST'];
    await say('U_SARA', '<@U0EARA> when is launch?', GENERAL);

    expect(slack.posts.map(({ channel, text }) => [channel, text])).toEqual([
      ['D-U_SARA', expect.any(String)],
      ['C1', "I've sent you my answer in a direct message."],
    ]);
  });
});

describe('when every try to answer fails', () => {
  const SORRY = "I couldn't answer that just now. Please ask me again.";

  it('says so where it was asked, and nowhere else', async () => {
    await addSlack();
    await channels.settle();
    slack.members = { C1: ['U_SARA', 'U_LINA'] };
    slack.posts.length = 0;
    models.agent = () => {
      throw new EaraError('model_output_invalid', 'junk');
    };
    await say('U_SARA', 'When is the offsite?', DM);
    await say('U_SARA', '<@U0EARA> when is the offsite?', GENERAL);
    const ts = `1796115600.00${eventId}`;
    await say('U_SARA', 'Just talking to the team.', GENERAL);
    await channels.settle({ untilGivenUp: true });
    expect(slack.posts).toEqual([
      { channel: 'D1', text: SORRY },
      { channel: 'C1', text: SORRY, threadTs: ts },
    ]);
  });
});
