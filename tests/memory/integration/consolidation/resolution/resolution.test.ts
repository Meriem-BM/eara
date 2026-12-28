import { deleteThread } from '@memory/consolidation/forgetting/conversation.ts';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import {
  launchDecision,
  launchMeeting,
  meeting,
  meetingAWeekLater,
  said,
} from '@support/fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
import { makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf, type WriteHarness, writeHarness } from '@support/harnesses/write.ts';
import { describe, expect, it } from 'vitest';

// End to end through ingestTranscript: what decide.test can't show on its own, which
// is who ends up seeing what after a change, a late meeting, a fulfilment or a duplicate.

describe('ingestTranscript: resolution', () => {
  const invoicePromise = said({
    kind: 'commitment',
    quote: "I'll send the invoice by Friday.",
    speaker: 'Lina Haddad',
    heldBy: 'Lina Haddad',
    dueDate: '2026-11-14',
  });
  const invoiceSent = said({
    kind: 'status',
    quote: 'I sent the invoice.',
    speaker: 'Lina Haddad',
    heldBy: 'Lina Haddad',
  });
  const fulfilInvoice = async (
    h: WriteHarness,
    fulfilledIn: Array<{ name: string; email?: string }>,
  ) => {
    h.extracts(invoicePromise, invoiceSent);
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('m1', [SARA, LINA, OMAR], [['Lina Haddad', "I'll send the invoice by Friday."]]),
    );
    h.resolves((input) => ({
      result: 'fulfills',
      targetId: input.existing.find((r) => r.kind === 'commitment')?.id ?? '',
      reason: 'done',
    }));
    return ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meetingAWeekLater('m2', fulfilledIn, [['Lina Haddad', 'I sent the invoice.']]),
    );
  };

  it('others can write while the resolver compares, and what they changed counts', async () => {
    const h = await writeHarness();
    await makeOwner(people.sara);
    const moved = said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' });
    h.extracts(launchDecision, moved);
    const { threadId } = await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    let asked = 0;
    const comparing: typeof h.deps = {
      ...h.deps,
      resolver: {
        version: h.deps.resolver.version,
        classify: async ({ existing }) => {
          asked += 1;
          await deleteThread(h.deps, scopeOf(people.sara), threadId);
          return { result: 'supersedes', targetId: existing[0]?.id ?? '', reason: 'moved' };
        },
      },
    };

    const result = await ingestTranscript(
      comparing,
      scopeOf(people.sara),
      meetingAWeekLater('m2', [SARA], [['Sara Lindqvist', 'We moved the launch to January 20.']]),
    );

    // The decision it replaced is gone by the time it is saved: it stands on its own.
    expect(asked).toBe(1);
    expect(result.records).toMatchObject({ created: 1, superseded: 0 });
  });

  it('supersedes: the new version continues the chain and closes the old one', async () => {
    const h = await writeHarness();
    const moved = said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' });
    h.extracts(launchDecision, moved);
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    h.resolves((input) => ({
      result: 'supersedes',
      targetId: input.existing[0]?.id ?? '',
      reason: 'changed',
    }));

    const result = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meetingAWeekLater(
        'weekly-11-19',
        [SARA, LINA],
        [['Sara Lindqvist', 'We moved the launch to January 20.']],
      ),
    );

    const [v1, v2] = (await h.read()).records;
    expect(result.records).toMatchObject({ created: 1, superseded: 1 });
    expect(v2).toMatchObject({ chainId: v1?.chainId, version: 2, closedAt: null });
    expect(v1?.closedAt).toEqual(v2?.saidAt);
    expect((await h.read()).edges).toMatchObject([
      { fromId: v2?.id, toId: v1?.id, kind: 'supersedes', createdBy: 'resolve@fake' },
    ]);
  });

  it('supersedes, but ingested late: an older statement never replaces a newer one', async () => {
    const h = await writeHarness();
    const moved = said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' });
    const launch = said({ quote: 'We launch on December 15.', speaker: 'Sara Lindqvist' });
    h.extracts(moved, launch);
    const newer = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meetingAWeekLater(
        'm-new',
        [SARA, LINA],
        [['Sara Lindqvist', 'We moved the launch to January 20.']],
      ),
    );
    // The resolver only compares wording; it calls the older line the change.
    h.resolves((input) => ({
      result: 'supersedes',
      targetId: input.existing[0]?.id ?? '',
      reason: 'different date',
    }));
    const result = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('m-old', [SARA, LINA], [['Sara Lindqvist', 'We launch on December 15.']]),
    );

    const [current, old] = (await h.read()).records;
    expect(result.records).toMatchObject({ created: 1, superseded: 0 });
    expect(current?.closedAt).toBeNull();
    expect(old).toMatchObject({ version: 1, closedAt: null });
    expect(old?.chainId).not.toBe(current?.chainId);
    expect((await h.read()).edges).toMatchObject([
      { fromId: current?.id, toId: old?.id, kind: 'supersedes' },
    ]);
    const currentFor = () =>
      h.deps.scopedStore.withScope(scopeOf(people.lina), (tx) =>
        tx.listRecords({ kind: null, entityName: null, includeHistory: false, limit: 10 }),
      );
    expect((await currentFor()).map((record) => record.id)).toEqual([current?.id]);

    // Deleting the newer meeting leaves the older statement as the current one.
    await deleteThread(h.deps, scopeOf(people.sara), newer.threadId);
    expect((await currentFor()).map((record) => record.id)).toEqual([old?.id]);
  });

  it('fulfills: only people in both meetings see it done; the others still see it open', async () => {
    const h = await writeHarness();
    await fulfilInvoice(h, [SARA, LINA]);

    const [open, , done] = (await h.read()).records;
    expect(await h.membersOf(open?.audienceSetId ?? '')).toEqual(
      [people.sara, people.lina, people.omar].toSorted(),
    );
    expect(await h.membersOf(done?.audienceSetId ?? '')).toEqual(
      [people.sara, people.lina].toSorted(),
    );
  });

  it('said again in a smaller conversation: the team still sees what it heard, and the repeat stays private', async () => {
    const h = await writeHarness();
    h.extracts(launchDecision);
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    const heardByTeam = (await h.read()).records[0];
    h.resolves((input) => ({
      result: 'duplicate',
      targetId: input.existing[0]?.id ?? '',
      reason: 'same',
    }));

    const result = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meetingAWeekLater('one-on-one', [SARA], [['Sara Lindqvist', 'We launch on December 1.']]),
    );

    expect(result.records).toMatchObject({ created: 1, duplicates: 0 });
    const { records, sources } = await h.read();
    expect(records).toHaveLength(2);
    expect(sources).toHaveLength(2);
    expect(records[0]).toEqual(heardByTeam);
    expect(await h.membersOf(records[1]?.audienceSetId ?? '')).toEqual([people.sara]);
  });

  it('repeated by the same people: one record, however often, whoever else heard it', async () => {
    const h = await writeHarness();
    h.extracts(launchDecision);
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    h.resolves((input) => ({
      result: 'duplicate',
      targetId: input.existing[0]?.id ?? '',
      reason: 'same',
    }));
    const alone = (title: string) =>
      ingestTranscript(
        h.deps,
        scopeOf(people.sara),
        meetingAWeekLater(title, [SARA], [['Sara Lindqvist', 'We launch on December 1.']]),
      );
    await alone('note-1');

    const again = await alone('note-2');

    expect(again.records).toMatchObject({ created: 0, duplicates: 1 });
    expect((await h.read()).records).toHaveLength(2);
    expect((await h.read()).sources).toHaveLength(3);
  });

  it('duplicate between meetings with nobody in common: kept as two records', async () => {
    const h = await writeHarness();
    h.extracts(launchDecision, said({ quote: 'We launch on December 1.', speaker: 'Omar Said' }));
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    h.resolves((input) => ({
      result: 'duplicate',
      targetId: input.existing[0]?.id ?? '',
      reason: 'same',
    }));

    const result = await ingestTranscript(
      h.deps,
      scopeOf(people.omar),
      meetingAWeekLater('omar-solo', [OMAR], [['Omar Said', 'We launch on December 1.']]),
    );

    expect(result.records).toMatchObject({ created: 1, duplicates: 0 });
    const [first, second] = (await h.read()).records;
    expect(await h.membersOf(first?.audienceSetId ?? '')).not.toContain(people.omar);
    expect(await h.membersOf(second?.audienceSetId ?? '')).toEqual([people.omar]);
  });

  describe('announced to people who missed the change', () => {
    const TEAM = [SARA, LINA, OMAR];
    const currentFor = async (h: WriteHarness, personId: string) => {
      const records = await h.deps.scopedStore.withScope(scopeOf(personId), (tx) =>
        tx.listRecords({ kind: null, entityName: null, includeHistory: false, limit: 10 }),
      );
      return records.map(({ content, commitmentState }) => ({ content, commitmentState }));
    };
    const saysTheSameAs = (h: WriteHarness, content: string) =>
      h.resolves((input) => {
        const same = input.existing.find((record) => record.content === content);
        return same === undefined
          ? { result: 'new', reason: 'nothing alike' }
          : { result: 'duplicate', targetId: same.id, reason: 'same' };
      });

    it('a new date replaces the old one for them too', async () => {
      const h = await writeHarness();
      const line = 'We moved the launch to January 20.';
      h.extracts(launchDecision, said({ quote: line, speaker: 'Sara Lindqvist' }));
      const inMeeting = (id: string, who: typeof TEAM, text: string, day: string) =>
        ingestTranscript(
          h.deps,
          scopeOf(people.sara),
          meeting(id, who, [['Sara Lindqvist', text]], `${day}T13:00:00Z`),
        );
      await inMeeting('all-1', TEAM, 'We launch on December 1.', '2026-11-12');
      h.resolves((input) => ({
        result: 'supersedes',
        targetId: input.existing[0]?.id ?? '',
        reason: 'changed',
      }));
      await inMeeting('private', [SARA, LINA], line, '2026-11-19');
      saysTheSameAs(h, line);
      await inMeeting('all-2', TEAM, line, '2026-11-26');

      for (const id of [people.sara, people.omar]) {
        expect(await currentFor(h, id)).toEqual([{ content: line, commitmentState: null }]);
      }
    });

    it('a promise that was kept is done for them too', async () => {
      const h = await writeHarness();
      await fulfilInvoice(h, [SARA, LINA]);
      saysTheSameAs(h, 'I sent the invoice.');
      await ingestTranscript(
        h.deps,
        scopeOf(people.sara),
        meeting('all-2', TEAM, [['Lina Haddad', 'I sent the invoice.']], '2026-11-26T13:00:00Z'),
      );

      expect(await currentFor(h, people.omar)).toContainEqual({
        content: "I'll send the invoice by Friday.",
        commitmentState: 'done',
      });
      expect(await currentFor(h, people.omar)).not.toContainEqual(
        expect.objectContaining({ commitmentState: 'open' }),
      );
    });
  });
});
