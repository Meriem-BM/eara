import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mergeInvitation, type NewBot, type RecallClient } from '@eara/channels';
import { type Clock, EaraError } from '@eara/core';
import {
  createPgAssistantStore,
  createPgMeetingBots,
  createPgMeetingInviteDirectory,
  createPgMeetingInvites,
} from '@eara/storage';
import { openDatabases } from '@support/db.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf, workspaceId } from '@support/harnesses/write.ts';
import { bookMeetings } from '@worker/meetings/book.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// Booking Recall bots for the meetings the assistant was invited to: within the hour
// before each occurrence, once, and taken back when the meeting moves or is cancelled.

const { app, close } = openDatabases();
afterAll(close);

const fixture = (name: string) =>
  readFileSync(join(__dirname, '../../channels/unit/calendar/fixtures', `${name}.ics`), 'utf8');

const invites = createPgMeetingInvites(app);
const all = createPgMeetingInviteDirectory(app);
/** Other workspaces may hold invitations (dev data): book only this one's. */
const directory = {
  invitersOf: all.invitersOf,
  invitesToBook: async (now: Date) =>
    (await all.invitesToBook(now)).filter((invite) => invite.workspaceId === workspaceId),
};

let created: NewBot[];
let deleted: string[];
let attempts: number;
/** What Recall does with the next bots asked for: refuse them, or be down. */
let failures: EaraError[];
/** What Recall does with the next bots taken back. */
let deleteFailures: EaraError[];
/** Recall makes the next bot, but its answer is lost. */
let answerLost: boolean;
const recall: RecallClient = {
  createBot: async (bot) => {
    attempts += 1;
    const failure = failures.shift();
    if (failure !== undefined) throw failure;
    created.push(bot);
    if (answerLost) {
      answerLost = false;
      throw new EaraError('channel_unavailable', 'Recall did not accept the request');
    }
    return { botId: `bot-${created.length}` };
  },
  findBot: async (bookingRef) => {
    const index = created.findIndex((bot) => bot.metadata['booking_ref'] === bookingRef);
    return index === -1 ? null : { botId: `bot-${index + 1}` };
  },
  deleteBot: async (botId) => {
    const failure = deleteFailures.shift();
    if (failure !== undefined) throw failure;
    deleted.push(botId);
  },
  leave: async () => {},
  sendChat: async () => {},
  transcript: async () => [],
};

async function save(...names: string[]): Promise<void> {
  const scope = scopeOf(people.sara);
  for (const name of names) {
    const stored = await invites.get(scope, 'weekly-1@google.com');
    const merged = mergeInvitation(stored?.ics ?? null, fixture(name));
    await invites.save(scope, {
      uid: 'weekly-1@google.com',
      ics: merged.ics,
      active: merged.active,
    });
  }
}

const tickAt = (iso: string) => {
  const clock: Clock = { now: () => new Date(iso) };
  return bookMeetings({
    invites: directory,
    bots: createPgMeetingBots(app),
    assistants: createPgAssistantStore(app),
    recall,
    voice: { pageUrl: 'https://voice.test/page', realtimeUrl: 'wss://voice.test/rt' },
    sessionSecret: 'a-session-secret-of-at-least-32-chars!',
    clock,
  });
};

beforeEach(async () => {
  await readHarness();
  created = [];
  deleted = [];
  attempts = 0;
  failures = [];
  deleteFailures = [];
  answerLost = false;
});

/** The weekly meeting, its link changed (same times, a newer version). */
const relinked = () =>
  fixture('google-weekly')
    .replace('https://meet.google.com/abc-defg-hij', 'https://acme.zoom.us/j/999')
    .replace('SEQUENCE:0', 'SEQUENCE:1');

async function saveText(ics: string): Promise<void> {
  const scope = scopeOf(people.sara);
  const stored = await invites.get(scope, 'weekly-1@google.com');
  const merged = mergeInvitation(stored?.ics ?? null, ics);
  await invites.save(scope, { uid: 'weekly-1@google.com', ics: merged.ics, active: merged.active });
}

describe('booking meeting bots', () => {
  it('books each occurrence once, within the hour only', async () => {
    await save('google-weekly');
    expect(await tickAt('2026-03-19T07:30:00Z')).toEqual({ booked: 0, removed: 0 });
    expect(await tickAt('2026-03-19T08:30:00Z')).toEqual({ booked: 1, removed: 0 });
    expect(await tickAt('2026-03-19T08:31:00Z')).toEqual({ booked: 0, removed: 0 });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      joinAt: new Date('2026-03-19T09:00:00Z'),
      metadata: {
        workspace_id: workspaceId,
        joiner_id: people.sara,
        title: 'Weekly sync',
        started_at: '2026-03-19T09:00:00.000Z',
      },
    });
  });

  it('a meeting moved after booking loses its bot and is booked at the new time', async () => {
    await save('google-weekly');
    await tickAt('2026-03-26T08:30:00Z');
    await save('google-weekly-moved');
    expect(await tickAt('2026-03-26T08:31:00Z')).toEqual({ booked: 0, removed: 1 });
    expect(deleted).toEqual(['bot-1']);
    expect(await tickAt('2026-03-26T12:30:00Z')).toEqual({ booked: 1, removed: 0 });
    expect(created[1]?.joinAt).toEqual(new Date('2026-03-26T13:00:00Z'));
  });

  it('a cancelled meeting loses its bot', async () => {
    await save('google-weekly');
    await tickAt('2026-03-19T08:30:00Z');
    await save('google-weekly-cancel-all');
    expect(await tickAt('2026-03-19T08:40:00Z')).toEqual({ booked: 0, removed: 1 });
    expect(deleted).toEqual(['bot-1']);
  });

  it('a changed link loses the old bot and books the new one', async () => {
    await save('google-weekly');
    await tickAt('2026-03-19T08:30:00Z');
    await saveText(relinked());
    expect(await tickAt('2026-03-19T08:31:00Z')).toEqual({ booked: 1, removed: 1 });
    expect(deleted).toEqual(['bot-1']);
    expect(created[1]?.meetingUrl).toBe('https://acme.zoom.us/j/999');
  });

  it('a bot Recall will not take back does not stop the new one being booked', async () => {
    await save('google-weekly');
    await tickAt('2026-03-19T08:30:00Z');
    await saveText(relinked());
    deleteFailures = [new EaraError('invalid_input', 'Recall refused to delete the bot')];
    expect(await tickAt('2026-03-19T08:31:00Z')).toEqual({ booked: 1, removed: 1 });
  });

  it('a bot that could not be taken back during an outage is taken back later', async () => {
    await save('google-weekly');
    await tickAt('2026-03-19T08:30:00Z');
    await save('google-weekly-cancel-all');
    deleteFailures = [new EaraError('channel_unavailable', 'Recall did not accept the request')];
    expect(await tickAt('2026-03-19T08:40:00Z')).toEqual({ booked: 0, removed: 0 });
    expect(await tickAt('2026-03-19T08:41:00Z')).toEqual({ booked: 0, removed: 1 });
    expect(deleted).toEqual(['bot-1']);
  });

  it('a bot Recall made without saying so is found, not made twice', async () => {
    await save('google-weekly');
    answerLost = true;
    expect(await tickAt('2026-03-19T08:30:00Z')).toEqual({ booked: 0, removed: 0 });
    expect(await tickAt('2026-03-19T08:31:00Z')).toEqual({ booked: 1, removed: 0 });
    expect(created).toHaveLength(1);
    await save('google-weekly-cancel-all');
    await tickAt('2026-03-19T08:40:00Z');
    expect(deleted).toEqual(['bot-1']);
  });

  it('a link Recall refuses is tried once', async () => {
    await save('google-weekly');
    failures = [new EaraError('invalid_input', 'Recall refused the bot')];
    await tickAt('2026-03-19T08:30:00Z');
    await tickAt('2026-03-19T08:31:00Z');
    expect(attempts).toBe(1);
    expect(created).toEqual([]);
  });

  it('a Recall outage is tried again next pass, with one bot in the end', async () => {
    await save('google-weekly');
    failures = [new EaraError('channel_unavailable', 'Recall did not accept the request')];
    expect(await tickAt('2026-03-19T08:30:00Z')).toEqual({ booked: 0, removed: 0 });
    expect(await tickAt('2026-03-19T08:31:00Z')).toEqual({ booked: 1, removed: 0 });
    await tickAt('2026-03-19T08:32:00Z');
    expect(created).toHaveLength(1);
  });
});
