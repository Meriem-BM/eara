import { deleteThread } from '@memory/consolidation/deletion/delete-thread.ts';
import { ingestTranscript } from '@memory/ingestion/ingest-transcript.ts';
import {
  launchDecision,
  launchMeeting,
  meeting,
  meetingAWeekLater,
  said,
} from '@support/fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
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
    expect(v2).toMatchObject({ chainId: v1?.chainId, version: 2, validTo: null });
    expect(v1?.validTo).toEqual(v2?.validFrom);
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
    expect(current?.validTo).toBeNull();
    expect(old).toMatchObject({ version: 1, validTo: null });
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

  it('duplicate heard in a smaller meeting: one record, two sources, audience narrowed to who heard both', async () => {
    const h = await writeHarness();
    h.extracts(launchDecision);
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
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

    expect(result.records).toMatchObject({ created: 0, duplicates: 1 });
    expect((await h.read()).records).toHaveLength(1);
    expect((await h.read()).sources).toHaveLength(2);
    expect(await h.membersOf((await h.read()).records[0]?.audienceSetId ?? '')).toEqual([
      people.sara,
    ]);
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
});
