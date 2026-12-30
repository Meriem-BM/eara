import { en } from '@agent/wording/en.ts';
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

const ANA = { name: 'Ana Silva', email: 'ana@acme.test' };

function calendar(options: { access?: 'ok' | 'read_only'; changed?: boolean } = {}) {
  const booked: Booking[] = [];
  const team = { members: [ANA], timezone: 'Europe/Paris' };
  const booking: CalendarBooking = {
    access: async () => options.access ?? 'ok',
    attendees: async (_scope, names) => {
      const called = (name: string) =>
        team.members.filter((each) => each.email === name || each.name.startsWith(name));
      return {
        found: names.flatMap((name) => (called(name).length === 1 ? called(name) : [])),
        unknown: names.filter((name) => called(name).length === 0),
        ambiguous: names.filter((name) => called(name).length > 1),
      };
    },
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
    timezone: async () => team.timezone,
  };
  const ctx = {
    scope: { workspaceId: 'w', personId: 'p' },
    now: NOW,
    booking,
    wording: en,
  } as unknown as ToolContext;
  return { ctx, booked, team };
}

const input = (attendees: string[]) => ({
  title: 'Pricing review',
  date: '2027-01-13',
  start: '15:00',
  attendees,
});

/** Checks the request, as when it is shown to the asker, and returns what they say yes to. */
async function shown(ctx: ToolContext, attendees: string[]): Promise<unknown> {
  const checked = await bookingTool().check(ctx, input(attendees));
  if (!checked.ok) throw new Error(checked.error.message);
  return checked.change;
}

describe('book_meeting', () => {
  it('asks first and is offered in chat only', () => {
    const tool = bookingTool();
    expect(tool.approval).toBe('ask');
    expect(tool.surfaces).toEqual(['chat']);
  });

  it('invites only members, by their own address', async () => {
    const { ctx, team } = calendar();
    team.members.push(
      { name: 'Paul Roy', email: 'paul@acme.test' },
      { name: 'Paul Kane', email: 'paul.k@acme.test' },
    );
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
    expect(await bookingTool().check(ctx, input(['Ana']))).toMatchObject({
      ok: true,
      description:
        'Book "Pricing review" on Wed 13 Jan, 15:00–15:30 (Europe/Paris), with Ana Silva, on your Google Calendar. They get an invitation.',
    });
    expect(await bookingTool().check(ctx, input([]))).toMatchObject({
      description:
        'Book "Pricing review" on Wed 13 Jan, 15:00–15:30 (Europe/Paris), with no one else, on your Google Calendar.',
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
    const outcome = await bookingTool().call(ctx, await shown(ctx, ['Ana']), KEY);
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
    const { ctx } = calendar({ changed: true });
    const outcome = await bookingTool().call(ctx, await shown(ctx, []), KEY);
    expect(outcome).toMatchObject({ ok: false, error: { code: 'conflict' } });
  });

  it('books what was shown, whatever changed before the yes', async () => {
    const { ctx, booked, team } = calendar();
    const approved = await shown(ctx, ['Ana']);
    team.members.push({ name: 'Ana Costa', email: 'ana.c@acme.test' });
    team.timezone = 'America/New_York';

    expect(await bookingTool().call(ctx, approved, KEY)).toMatchObject({ ok: true });
    expect(booked).toEqual([
      {
        title: 'Pricing review',
        start: new Date('2027-01-13T14:00:00Z'),
        end: new Date('2027-01-13T14:30:00Z'),
        attendees: [ANA],
      },
    ]);
  });

  it('invites nobody who left the team before the yes', async () => {
    const { ctx, booked, team } = calendar();
    const approved = await shown(ctx, ['Ana']);
    team.members = [];
    expect(await bookingTool().call(ctx, approved, KEY)).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining('Ana Silva') },
    });
    expect(booked).toEqual([]);
  });
});
