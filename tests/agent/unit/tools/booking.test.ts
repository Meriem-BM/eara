import type { ToolContext } from '@eara/agent';
import { TOOLS } from '@eara/agent';
import type { Booking, CalendarBooking } from '@eara/core';
import { describe, expect, it } from 'vitest';

// Booking a meeting: who may be invited, what the asker is told, and what is checked.

const KEY = '0000aaaa-bbbb-4ccc-8ddd-eeeeffff0000';
const NOW = new Date('2027-01-12T09:00:00Z');

function bookingTool() {
  const tool = TOOLS.find((candidate) => candidate.name === 'book_meeting');
  if (tool?.effect !== 'action') throw new Error('no book_meeting');
  return tool;
}

function calendar(options: { access?: 'ok' | 'read_only'; changed?: boolean } = {}) {
  const booked: Booking[] = [];
  const booking: CalendarBooking = {
    access: async () => options.access ?? 'ok',
    attendees: async (_scope, names) => ({
      found: names
        .filter((name) => name === 'Ana')
        .map(() => ({ name: 'Ana Silva', email: 'ana@acme.test' })),
      unknown: names.filter((name) => name !== 'Ana' && name !== 'Paul'),
      ambiguous: names.filter((name) => name === 'Paul'),
    }),
    book: async (_scope, meeting) => {
      booked.push(meeting);
      const start = options.changed ? new Date(meeting.start.getTime() + 3600_000) : meeting.start;
      return {
        status: 'booked',
        event: {
          id: KEY.replaceAll('-', ''),
          start: start.toISOString(),
          end: meeting.end.toISOString(),
          attendees: meeting.attendees.map((a) => a.email),
        },
      };
    },
    findByKey: async () => null,
    timezone: async () => 'Europe/Paris',
  };
  const ctx = {
    scope: { workspaceId: 'w', personId: 'p' },
    now: NOW,
    booking,
  } as unknown as ToolContext;
  return { ctx, booked };
}

const input = (attendees: string[]) => ({
  title: 'Pricing review',
  date: '2027-01-13',
  start: '15:00',
  attendees,
});

describe('book_meeting', () => {
  it('asks first and is offered in chat only', () => {
    const tool = bookingTool();
    expect(tool.approval).toBe('ask');
    expect(tool.surfaces).toEqual(['chat']);
  });

  it('invites only members, by their own address', async () => {
    const { ctx } = calendar();
    expect(await bookingTool().check(ctx, input(['Ana', 'Mallory']))).toMatchObject({
      ok: false,
      error: { code: 'not_authorized', message: expect.stringContaining('Mallory') },
    });
    expect(await bookingTool().check(ctx, input(['Paul']))).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining('Which Paul') },
    });
  });

  it('describes exactly what will happen, in the workspace time zone', async () => {
    const { ctx } = calendar();
    expect(await bookingTool().check(ctx, input(['Ana']))).toEqual({
      ok: true,
      description:
        'Book "Pricing review" on Wed 13 Jan, 15:00–15:30 (Europe/Paris), with Ana Silva, on your Google Calendar; they get an invitation.',
    });
  });

  it('a calendar that can only be read, or a time gone by, is refused', async () => {
    expect(
      await bookingTool().check(calendar({ access: 'read_only' }).ctx, input([])),
    ).toMatchObject({
      ok: false,
      error: { message: 'Reconnect your calendar so I can add events to it.' },
    });
    const past = { ...input([]), date: '2027-01-11' };
    expect(await bookingTool().check(calendar().ctx, past)).toMatchObject({
      ok: false,
      error: { message: 'That time has passed.' },
    });
  });

  it('books under the operation key and verifies what came back', async () => {
    const { ctx, booked } = calendar();
    const outcome = await bookingTool().call(ctx, input(['Ana']), KEY);
    expect(booked[0]).toMatchObject({
      start: new Date('2027-01-13T14:00:00Z'),
      end: new Date('2027-01-13T14:30:00Z'),
      attendees: [{ name: 'Ana Silva', email: 'ana@acme.test' }],
    });
    expect(outcome).toMatchObject({
      ok: true,
      output: {
        receipts: [{ type: 'calendar', text: expect.stringContaining('Booked "Pricing review"') }],
      },
    });
  });

  it('a booking Google changed is reported, not trusted', async () => {
    const outcome = await bookingTool().call(calendar({ changed: true }).ctx, input([]), KEY);
    expect(outcome).toMatchObject({ ok: false, error: { code: 'conflict' } });
  });
});
