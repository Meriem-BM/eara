import { signLinkCode } from '@eara/channels';
import { type DiscordMessageJob, EaraError } from '@eara/core';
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
import { discord } from '@support/mocks/services/discord.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// Discord end to end: a message the Gateway queued → the worker → memory and Postgres
// → what the bot sends back.

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  api = app();
});
afterAll(closeDatabases);

let messageId = 0;
const say = (
  text: string,
  where: { channelId: string; guildId: string | null },
  mentionsEara = false,
) => {
  messageId += 1;
  const message: DiscordMessageJob = {
    messageId: `m${messageId}`,
    ...where,
    author: { id: 'sara-discord', name: 'Sara' },
    text,
    at: '2026-12-08T09:00:00.000Z',
    mentionsEara,
  };
  return discord.say(message);
};
const DM = { channelId: 'dm-1', guildId: null };
const GENERAL = { channelId: 'general', guildId: 'g-1' };

const codeFor = (personId: string) =>
  signLinkCode({ workspaceId: W, personId }, channels.linkSecret, new Date('2026-12-08T10:00:00Z'));

const buffered = () =>
  admin
    .selectFrom('inbound_messages')
    .select(['channel', 'thread_external_id'])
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

describe('discord', () => {
  it("a private chat is its member's alone; only a channel others write in is the team's", async () => {
    await say(`link ${codeFor(people.sara)}`, DM);
    await say(`link ${codeFor(people.sara)}`, GENERAL);
    expect(await shared()).toEqual({ 'dm-1': false, general: true });
  });

  it('gives a signed-in member their code and the link that adds the bot', async () => {
    const response = await api.request('/channels/discord/link', {
      method: 'POST',
      headers: await headers(people.lina),
    });
    const { addUrl } = (await response.json()) as { addUrl: string };
    expect(addUrl).toBe(
      'https://discord.com/oauth2/authorize?client_id=1234567890&scope=bot&permissions=68608',
    );
  });

  it('links a direct message from a code, then keeps and answers what is sent there', async () => {
    await say(`link ${codeFor(people.sara)}`, DM);
    expect(discord.sent.at(-1)?.text).toMatch(/^Hi! I'm Eara, .*Fernway/);

    await say('When is the launch?', DM);
    expect(await buffered()).toEqual([{ channel: 'discord', thread_external_id: 'dm-1' }]);
    expect(discord.sent.at(-1)).toEqual({ channelId: 'dm-1', text: expect.any(String) });
  });

  it('keeps nothing from a direct message nobody linked, and says how to link', async () => {
    await say('When is the launch?', DM);
    expect(await buffered()).toEqual([]);
    expect(discord.sent).toEqual([
      { channelId: 'dm-1', text: expect.stringMatching(/link <code>/) },
    ]);
  });

  it('mentioned in a channel nobody linked, says how to link it and keeps nothing', async () => {
    await say(`link ${codeFor(people.sara)}`, DM);
    discord.sent.length = 0;
    await say('Just talking to the team.', GENERAL);
    await say('When is the launch?', GENERAL, true);
    expect(discord.sent).toEqual([
      { channelId: 'general', text: expect.stringMatching(/isn't linked yet.*link <code>/) },
    ]);
    expect(await buffered()).toEqual([]);
  });

  it('turns down a code that was changed', async () => {
    await say(`link ${codeFor(people.sara)}x`, DM);
    expect(discord.sent.at(-1)?.text).toMatch(/expired or isn't valid/);
  });

  it('in a linked channel, answers a mention in a direct message, never in the channel', async () => {
    await say(`link ${codeFor(people.sara)}`, GENERAL);
    await say('Launch is on Friday.', GENERAL);
    await say('when is launch?', GENERAL, true);

    expect(discord.sent.slice(1).map(({ channelId }) => channelId)).toEqual([
      'dm-sara-discord',
      'general',
    ]);
    expect(discord.sent[2]?.text).toBe("I've sent you my answer in a direct message.");
    expect(await buffered()).toHaveLength(2);
  });

  it('in a server, "link" followed by a word is just talk', async () => {
    await say(`link ${codeFor(people.sara)}`, GENERAL);
    await say('link please', GENERAL);
    expect(discord.sent).toHaveLength(1);
    expect(await buffered()).toHaveLength(1);
  });

  it('says so where it was asked when every try to answer failed', async () => {
    await say(`link ${codeFor(people.sara)}`, DM);
    await say(`link ${codeFor(people.sara)}`, GENERAL);
    discord.sent.length = 0;
    models.agent = () => {
      throw new EaraError('model_output_invalid', 'junk');
    };
    await say('When is the offsite?', DM);
    await say('When is the offsite?', GENERAL, true);
    await say('Just talking to the team.', GENERAL);
    await channels.settle({ untilGivenUp: true });
    const text = "I couldn't answer that just now. Please ask me again.";
    expect(discord.sent).toEqual([
      { channelId: 'dm-1', text },
      { channelId: 'general', text },
    ]);
  });
});
