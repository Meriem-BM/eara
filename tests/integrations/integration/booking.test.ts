import { createCalendarBooking, type GoogleClient } from '@eara/integrations';
import { createPgAssistantStore, createPgCalendarAccounts, createPgTeamStore } from '@eara/storage';
import { openDatabases } from '@support/db.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { afterAll, describe, expect, it } from 'vitest';

// Booking on a member's own Google Calendar: who may be invited, and what it needs.

const { app, close } = openDatabases();
afterAll(close);

const inserted: Parameters<GoogleClient['insertEvent']>[1][] = [];
const google: GoogleClient = {
  authUrl: () => '',
  exchange: async () => ({ refreshToken: 'r', email: 'e', canWrite: true }),
  accessToken: async () => 'access-1',
  revoke: async () => {},
  events: async () => [],
  insertEvent: async (_token, event) => {
    inserted.push(event);
    return {
      id: event.id,
      start: event.start,
      end: event.end,
      allDay: false,
      title: event.title,
      attendees: event.attendees.map((email) => ({ name: null, email })),
      iCalUid: '',
    };
  },
  eventById: async () => null,
};

async function bookingFor(canWrite: boolean) {
  const h = await readHarness();
  const scope = scopeOf(people.sara);
  const accounts = createPgCalendarAccounts(app, Buffer.alloc(32, 7));
  await accounts.save(scope, { email: 'sara@gmail.test', refreshToken: 'r-1', canWrite });
  await createPgAssistantStore(app).update(scope, { name: 'Nova', timezone: 'Europe/Paris' });
  const booking = createCalendarBooking({
    accounts,
    assistants: createPgAssistantStore(app),
    team: createPgTeamStore(app),
    google,
    clock: h.deps.clock,
    assistantAddress: null,
  });
  return { booking, scope };
}

const meeting = (attendees: { name: string; email: string }[]) => ({
  title: 'Pricing review',
  start: new Date('2027-01-13T14:00:00Z'),
  end: new Date('2027-01-13T14:30:00Z'),
  attendees,
});

describe('booking on a member calendar', () => {
  it('matches members by whole name or a unique first name, to their sign-in address', async () => {
    const { booking, scope } = await bookingFor(true);
    const first = LINA.name.split(' ')[0] ?? '';
    expect(await booking.attendees(scope, [OMAR.name.toLowerCase(), first, 'Mallory'])).toEqual({
      found: [
        { name: OMAR.name, email: expect.stringMatching(/omar@example\.test$/) },
        { name: LINA.name, email: expect.stringMatching(/lina@example\.test$/) },
      ],
      unknown: ['Mallory'],
      ambiguous: [],
    });
    expect((await booking.attendees(scope, [SARA.name])).found).toHaveLength(1);
  });

  it('books under the key, without dashes, in the asker calendar', async () => {
    const { booking, scope } = await bookingFor(true);
    inserted.length = 0;
    const result = await booking.book(
      scope,
      meeting([{ name: LINA.name, email: 'lina@example.test' }]),
      '0000aaaa-bbbb-4ccc-8ddd-eeeeffff0000',
    );
    expect(result).toMatchObject({
      status: 'booked',
      event: { id: '0000aaaabbbb4ccc8dddeeeeffff0000' },
    });
    expect(inserted[0]).toMatchObject({ attendees: ['lina@example.test'] });
  });

  it('a connection with read-only access cannot book', async () => {
    const { booking, scope } = await bookingFor(false);
    inserted.length = 0;
    expect(await booking.book(scope, meeting([]), 'k')).toEqual({ status: 'read_only' });
    expect(inserted).toHaveLength(0);
  });
});
