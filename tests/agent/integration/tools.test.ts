import { createEvidence } from '@agent/loop/answer/evidence.ts';
import type { Evidence } from '@agent/loop/types/answer.ts';
import { en } from '@agent/wording/en.ts';
import { type ReadTool, TOOLS, type ToolContext, type ToolOutput } from '@eara/agent';
import { EaraError } from '@eara/core';
import { createCalendarReader, type GoogleClient } from '@eara/integrations';
import { createMemoryReader } from '@eara/memory';
import { createPgAssistantStore, createPgCalendarAccounts } from '@eara/storage';
import { openDatabases } from '@support/db.ts';
import {
  launchMovedWithoutLina,
  promisesMade,
  type ReadHarness,
  readHarness,
} from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { afterAll, describe, expect, it } from 'vitest';

// Each read tool on its own, against real memory, in the asker's scope.

const MOVED = 'We moved the launch to January 20.';
const FIRST = 'We launch on December 15.';

function readTool(name: string): ReadTool {
  const tool = TOOLS.find((candidate) => candidate.name === name);
  if (tool?.effect !== 'read') throw new Error(`no read tool ${name}`);
  return tool;
}

async function contextFor(h: ReadHarness, personId: string) {
  const reader = createMemoryReader(h.readDeps);
  const scope = scopeOf(personId);
  const evidence: Evidence = createEvidence();
  const ctx: ToolContext = {
    scope,
    asker: await reader.member(scope),
    reader,
    now: h.deps.clock.now(),
    resolve: (ref) => evidence.get(ref),
    calendar: null,
    booking: null,
    meetings: null,
    web: null,
    github: null,
    githubChanges: null,
    teammates: null,
    followUps: null,
    room: null,
    data: null,
    askedIn: null,
    wording: en,
    changes: null,
    signal: new AbortController().signal,
  };
  /** Calls a tool and files what it returned, as the loop does. Fails on an error outcome. */
  const call = async (name: string, input: unknown): Promise<ToolOutput> => {
    const outcome = await readTool(name).call(ctx, input);
    if (!outcome.ok) throw new Error(`${name}: ${outcome.error.code}`);
    evidence.add(outcome.output.receipts);
    return outcome.output;
  };
  const refOf = (text: string) => {
    const [found] = evidence.add(evidence.all().filter((receipt) => receipt.text.includes(text)));
    if (found === undefined) throw new Error(`nothing returned says "${text}"`);
    return found.ref;
  };
  return { ctx, call, refOf };
}

const texts = (output: ToolOutput) => output.receipts.map((receipt) => receipt.text).join('\n');

describe('read tools', () => {
  it('search_memory warns when nothing it found mentions the name asked about', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { call } = await contextFor(h, people.sara);
    const about = async (name: string) =>
      (await call('search_memory', { query: 'launch date', names: [name] })).data;
    expect(await about('Orchard')).toMatchObject({
      warning: expect.stringContaining('Nothing here mentions "Orchard"'),
    });
    expect(await about('LAUNCH')).toBeUndefined();
  });

  it('search_memory knows a project by its name, with or without the word "project"', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { call } = await contextFor(h, people.sara);
    const about = async (name: string) =>
      (await call('search_memory', { query: 'launch date', names: [name] })).data;
    expect(await about('Project Launch')).toBeUndefined();
    // "Lau" is in "launch", and is another name.
    expect(await about('Project Lau')).toMatchObject({ warning: expect.any(String) });
    expect(await about('Project Orchard')).toMatchObject({ warning: expect.any(String) });
    // Nothing but common words: only the whole name counts.
    expect(await about('The Project')).toMatchObject({ warning: expect.any(String) });
  });

  it('search_memory finds the launch decision as an item to cite', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { call } = await contextFor(h, people.sara);

    const found = await call('search_memory', { query: 'launch date' });

    expect(texts(found)).toContain(MOVED);
  });

  it("list_commitments lists Sara's open commitments due by a date", async () => {
    const h = await readHarness();
    await promisesMade(h);
    const { call } = await contextFor(h, people.lina);
    const sara = await contextFor(h, people.sara);

    const due = await sara.call('list_commitments', {
      person: 'Sara',
      dueBy: '2026-12-20',
      state: 'open',
    });
    const mine = await sara.call('list_commitments', { person: 'me' });

    expect(due.receipts).toMatchObject([{ type: 'record' }]);
    expect(texts(due)).toContain('Sara will send the contract.');
    expect(texts(due)).toContain('due 2026-12-18');
    expect(texts(mine)).not.toContain('Omar');
    // Lina wasn't in that meeting.
    expect((await call('list_commitments', {})).receipts).toEqual([]);
  });

  it('list_commitments calls an open promise overdue from the day after it was due', async () => {
    const h = await readHarness();
    await promisesMade(h);
    const { ctx, call } = await contextFor(h, people.sara);

    ctx.now = new Date('2026-12-18T23:00:00Z');
    expect(texts(await call('list_commitments', { state: 'overdue' }))).toContain(
      'Nothing is overdue on 2026-12-18',
    );
    const today = await call('list_commitments', { state: 'overdue', asOf: '2026-12-18' });
    expect(texts(today)).toContain('Nothing is overdue on 2026-12-18');
    ctx.now = new Date('2026-12-19T01:00:00Z');
    const late = await call('list_commitments', { state: 'overdue' });
    expect(late.receipts).toHaveLength(1);
    expect(texts(late)).toContain('Sara will send the contract.');
    // Still only those due by the day asked about.
    const earlier = await call('list_commitments', { state: 'overdue', dueBy: '2026-12-17' });
    expect(earlier.receipts).toEqual([]);
  });

  it('promises and project state stand as they did on a past date', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    await promisesMade(h);
    const { ctx, call } = await contextFor(h, people.sara);
    const before = { asOf: '2026-12-09' };
    const pastRun = { ...ctx, asOf: new Date('2026-12-09T12:00:00Z') };

    expect(texts(await call('list_commitments', {}))).toContain('Sara will send the contract.');
    expect((await call('list_commitments', before)).receipts).toEqual([]);
    expect(await readTool('list_commitments').call(pastRun, {})).toMatchObject({
      ok: true,
      output: { receipts: [] },
    });
    const state = await call('get_project_state', { project: 'Launch', ...before });
    expect(texts(state)).toContain(MOVED);
    expect(texts(state)).not.toContain('contract');
  });

  it('get_record_history shows the earlier date for a ref from this run, and refuses any other ref', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { ctx, call, refOf } = await contextFor(h, people.sara);
    await call('search_memory', { query: 'launch' });

    const history = await call('get_record_history', { ref: refOf(MOVED) });
    const unknown = await readTool('get_record_history').call(ctx, { ref: 'm99' });

    expect(texts(history)).toContain(FIRST);
    expect(texts(history)).toContain(MOVED);
    expect(unknown).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });

  it('get_source gives who said a record, where and when', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { call, refOf } = await contextFor(h, people.sara);
    await call('search_memory', { query: 'launch' });

    const source = await call('get_source', { ref: refOf(MOVED) });

    expect(source.data).toMatchObject({
      sources: [{ quote: MOVED, speaker: 'Sara Lindqvist', when: '2026-11-19T13:00:10.000Z' }],
    });
    // The loop checks the quotes as it does what can be cited.
    expect(source.alsoRead).toEqual([MOVED]);
  });

  it("get_project_state gives the project's current records and open commitments", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    await promisesMade(h);
    const { call } = await contextFor(h, people.sara);

    const state = await call('get_project_state', { project: 'Launch' });

    expect(texts(state)).toContain(MOVED);
    expect(texts(state)).not.toContain(FIRST);
    expect(texts(state)).toContain('Sara will send the contract.');
    // Open commitments first: a long project's records give way before what is still owed.
    expect(texts(state).indexOf('Sara will send the contract.')).toBeLessThan(
      texts(state).indexOf(MOVED),
    );
  });

  it("no tool shows Lina the version from the meeting she wasn't in", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { call, refOf } = await contextFor(h, people.lina);

    const searched = await call('search_memory', { query: 'launch' });
    const history = await call('get_record_history', { ref: refOf(FIRST) });
    const state = await call('get_project_state', { project: 'Launch' });

    for (const output of [searched, history, state]) expect(texts(output)).not.toContain(MOVED);
  });
});

describe('list_meetings', () => {
  const { app, close } = openDatabases();
  afterAll(close);
  const key = Buffer.alloc(32, 3);
  const accounts = createPgCalendarAccounts(app, key);
  const asked: Array<{ from: Date; to: Date }> = [];
  let refused = false;
  const google: GoogleClient = {
    authUrl: () => '',
    exchange: async () => ({ refreshToken: '', email: '', canWrite: false }),
    accessToken: async () => {
      if (refused) throw new EaraError('forbidden', 'revoked');
      return 'access';
    },
    revoke: async () => {},
    insertEvent: async () => {
      throw new Error('not in these tests');
    },
    eventById: async () => null,
    events: async (_token, from, to) => {
      asked.push({ from, to });
      return [
        {
          start: new Date('2026-12-08T09:00:00Z'),
          end: new Date('2026-12-08T09:30:00Z'),
          allDay: false,
          title: 'Pricing review',
          attendees: [
            { name: 'Omar Said', email: 'omar@fernway.test' },
            { name: null, email: 'nova@agent-tools.test' },
            // The asker's own line, as Google lists it.
            { name: null, email: 'sara@gmail.test' },
          ],
          id: 'e1',
        },
      ];
    },
  };

  async function meetingsFor(date: string | undefined) {
    const h = await readHarness();
    const scope = scopeOf(people.sara);
    await createPgAssistantStore(app).update(scope, {
      name: 'Nova',
      timezone: 'Europe/Paris',
    });
    await accounts.save(scope, { email: 'sara@gmail.test', refreshToken: 'r-1', canWrite: false });
    const { ctx } = await contextFor(h, people.sara);
    const calendar = createCalendarReader({
      accounts,
      assistants: createPgAssistantStore(app),
      google,
      clock: h.deps.clock,
      assistantAddress: 'nova@agent-tools.test',
    });
    const outcome = await readTool('list_meetings').call(
      { ...ctx, calendar },
      date === undefined ? {} : { date },
    );
    if (!outcome.ok) throw new Error(outcome.error.code);
    return outcome.output;
  }

  it('lists the asker’s meetings for a day', async () => {
    refused = false;
    asked.length = 0;
    const output = await meetingsFor('2026-12-08');
    // Local time, and the asker's own line left out.
    expect(output.receipts.map(({ type, text }) => [type, text])).toEqual([
      [
        'calendar',
        '2026-12-08, 10:00 to 10:30: Pricing review, with Omar Said, nova@agent-tools.test. The assistant is invited.',
      ],
    ]);
    // The assistant's day in Paris: midnight to midnight, local time.
    expect(asked).toEqual([
      { from: new Date('2026-12-07T23:00:00Z'), to: new Date('2026-12-08T23:00:00Z') },
    ]);
  });

  it('says the calendar is disconnected when access was revoked', async () => {
    refused = true;
    const output = await meetingsFor(undefined);
    expect(output.data).toEqual({ status: 'revoked' });
    expect((await accounts.get(scopeOf(people.sara)))?.status).toBe('revoked');
  });
});
