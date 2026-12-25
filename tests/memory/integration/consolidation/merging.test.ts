import { createMemoryEditor, createMemoryReader, type MergeRequest } from '@eara/memory';
import { eraseRemovedMember } from '@memory/consolidation/forgetting/expiry.ts';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { withAdmin } from '@support/db.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf, workspaceId } from '@support/harnesses/write.ts';
import { beforeEach, describe, expect, it } from 'vitest';

// The owner says that two people, or two topics, are the same. A person then sees what their
// duplicate was part of, and nobody else sees anything new.

const GUEST = { name: 'Omar H.' };
const BUDGET = 'Omar H. will send the budget.';

let h: ReadHarness;
beforeEach(async () => {
  h = await readHarness();
  await makeOwner(people.sara);
});

const editor = () => createMemoryEditor(h.deps);
const reader = () => createMemoryReader(h.readDeps);

async function merge(request: MergeRequest) {
  const { pair } = await editor().previewMerge(scopeOf(people.sara), request);
  await editor().merge(scopeOf(people.sara), pair);
}
async function split(request: MergeRequest) {
  const { pair } = await editor().previewSplit(scopeOf(people.sara), request);
  await editor().split(scopeOf(people.sara), pair);
}

const seenBy = async (personId: string, filter: { heldBy?: string; topic?: string } = {}) => {
  const records = await reader().listRecords(scopeOf(personId), {
    kind: null,
    entityName: filter.topic ?? null,
    includeHistory: false,
    ...(filter.heldBy === undefined ? {} : { heldBy: { names: [filter.heldBy], personIds: [] } }),
  });
  return records.map(({ content }) => content).sort();
};

/** One line said in a meeting with these people. */
async function saidIn(
  externalId: string,
  attendees: { name: string; email?: string }[],
  speaker: string,
  quote: string,
  topic = 'Budget',
  knownAs = speaker,
) {
  h.extracts(
    said({
      kind: 'claim',
      quote,
      speaker: knownAs,
      heldBy: knownAs,
      entities: [{ name: topic, kind: 'project' }],
    }),
  );
  await ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting(externalId, attendees, [[speaker, quote]]),
  );
}

describe('merging two people', () => {
  const same: MergeRequest = { kind: 'people', names: [GUEST.name, OMAR.name] };
  beforeEach(() => saidIn('budget-1', [SARA, GUEST], GUEST.name, BUDGET));

  it('shows the person what their duplicate was part of, nobody else, until it is undone', async () => {
    expect(await seenBy(people.omar)).toEqual([]);

    await merge(same);
    expect(await seenBy(people.omar)).toEqual([BUDGET]);
    expect(await seenBy(people.lina)).toEqual([]);

    await split({ kind: 'people', names: [OMAR.name, GUEST.name] });
    expect(await seenBy(people.omar)).toEqual([]);
    expect(await seenBy(people.sara)).toEqual([BUDGET]);
  });

  it('counts them as one in a room, and never lets anyone else hear it', async () => {
    await merge(same);
    const heardWith = async (other: string) => {
      const listenerIds = [people.sara, other];
      const found = await reader().recordCounts(
        { ...scopeOf(people.sara), listenerIds },
        h.deps.clock.now(),
      );
      return found.current;
    };
    expect([await heardWith(people.omar), await heardWith(people.lina)]).toEqual([1, 0]);
  });

  it('finds what either name said, under the real name', async () => {
    await merge(same);
    expect(await seenBy(people.sara, { heldBy: OMAR.name })).toEqual([BUDGET]);
    expect(await seenBy(people.sara, { heldBy: GUEST.name })).toEqual([BUDGET]);

    const [found] = await reader().search(scopeOf(people.sara), {
      searchText: 'budget',
      entities: [],
      people: [OMAR.name],
      conversations: [],
      kinds: [],
      timeRef: {},
      wantsHistory: false,
      wantsWording: false,
    });
    expect(found?.text).toContain('Said by Omar Said');
  });

  it('takes the next meeting of the duplicate as the real person', async () => {
    await merge(same);
    const before = (await h.read()).people.length;
    const line = 'The budget is ready.';
    // The model reads the meeting with the real name in it.
    await saidIn('budget-2', [SARA, GUEST], GUEST.name, line, 'Budget', OMAR.name);
    const { people: known, records } = await h.read();
    expect(known).toHaveLength(before);
    const ready = records.find(({ content }) => content === line);
    expect(ready?.assertedBy).toBe(people.omar);
    expect(await h.membersOf(ready?.audienceSetId ?? '')).toEqual([people.sara, people.omar]);
  });

  it('lets the person change what they said under the other name', async () => {
    const recordId = (await h.read()).records[0]?.id ?? '';
    await merge(same);
    await editor().forget(scopeOf(people.omar), {
      kind: 'memories',
      recordIds: [recordId],
      words: [],
    });
    expect(await seenBy(people.sara)).toEqual([]);
  });

  it("counts the person when deciding what is only someone's own", async () => {
    const own = async () =>
      (await reader().personalExport(scopeOf(people.sara))).remembered.map((r) => r.content);
    expect(await own()).toEqual([BUDGET]);
    await merge(same);
    expect(await own()).toEqual([]);

    // Sara leaves. Omar can see it now, so it isn't erased with her things.
    const left = new Date('2026-12-01T00:00:00Z');
    await withAdmin((client) =>
      client.query('UPDATE people SET user_id = NULL, role = NULL, removed_at = $2 WHERE id = $1', [
        people.sara,
        left,
      ]),
    );
    await eraseRemovedMember(h.deps, workspaceId, people.sara, new Date('2026-12-05T00:00:00Z'));
    expect(await seenBy(people.omar)).toEqual([BUDGET]);
  });

  it('is only for the owner, and never for two members or someone being erased', async () => {
    const asMember = editor().previewMerge(scopeOf(people.omar), same);
    await expect(asMember).rejects.toMatchObject({ code: 'forbidden' });
    const { pair } = await editor().previewMerge(scopeOf(people.sara), same);
    await expect(editor().merge(scopeOf(people.omar), pair)).rejects.toMatchObject({
      code: 'forbidden',
    });

    await expect(merge({ kind: 'people', names: [LINA.name, OMAR.name] })).rejects.toMatchObject({
      code: 'forbidden',
    });
    const twoMembers = { ...pair, duplicateId: people.lina };
    await expect(editor().merge(scopeOf(people.sara), twoMembers)).rejects.toMatchObject({
      code: 'conflict',
    });

    // What Lina alone could see is still there until it is erased.
    await withAdmin((client) =>
      client.query(
        'UPDATE people SET user_id = NULL, role = NULL, removed_at = now() WHERE id = $1',
        [people.lina],
      ),
    );
    await expect(merge({ kind: 'people', names: [LINA.name, OMAR.name] })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(editor().merge(scopeOf(people.sara), twoMembers)).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('never lets the owner merge anyone into themselves', async () => {
    const own: MergeRequest = { kind: 'people', names: [GUEST.name, SARA.name] };
    await expect(merge(own)).rejects.toMatchObject({ code: 'forbidden' });

    const { pair } = await editor().previewMerge(scopeOf(people.sara), same);
    const intoSelf = { ...pair, realId: people.sara };
    await expect(editor().merge(scopeOf(people.sara), intoSelf)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('gives a contact who joins what their duplicates were part of', async () => {
    await saidIn('budget-3', [SARA, { name: 'Nadia' }], 'Nadia', 'Nadia signs it.');
    await withAdmin(async (client) => {
      await client.query(
        `INSERT INTO identities (workspace_id, person_id, kind, value)
         SELECT workspace_id, id, 'email', 'memory-nadia@example.test' FROM people
         WHERE workspace_id = $1 AND display_name = $2`,
        [workspaceId, GUEST.name],
      );
      await client.query(
        `UPDATE workspaces SET invite_code = 'merge-test', invite_expires_at = now() + '1 day'
         WHERE id = $1`,
        [workspaceId],
      );
    });
    await merge({ kind: 'people', names: [GUEST.name, 'Nadia'] });
    const joined = await withAdmin(async (client) => {
      const { rows } = await client.query(
        `SELECT person_id FROM
         app_join_workspace('merge-test', 'memory-nadia@example.test', 'Nadia', now())`,
      );
      return rows[0]?.person_id;
    });
    expect(await seenBy(joined)).toEqual(['Nadia signs it.', BUDGET].sort());
    await withAdmin(async (client) => {
      await client.query('DELETE FROM workspaces WHERE id = $1', [workspaceId]);
      await client.query(`DELETE FROM users WHERE email = 'memory-nadia@example.test'`);
    });
  });
});

describe('merging two topics', () => {
  const same: MergeRequest = { kind: 'topics', names: ['Payments', 'Payments revamp'] };
  const OPEN = 'Payments goes out in May.';
  const SECRET = 'The revamp drops cards.';

  // Everyone heard of Payments. Only Sara and Omar heard of the revamp.
  beforeEach(async () => {
    await saidIn('open', [SARA, LINA, OMAR], SARA.name, OPEN, 'Payments');
    await saidIn('secret', [SARA, OMAR], SARA.name, SECRET, 'Payments revamp');
  });

  it('finds both under either name, until it is undone', async () => {
    await merge(same);
    expect(await seenBy(people.omar, { topic: 'payments' })).toEqual([OPEN, SECRET]);
    expect(await seenBy(people.omar, { topic: 'Payments revamp' })).toEqual([OPEN, SECRET]);

    await split(same);
    expect(await seenBy(people.omar, { topic: 'payments' })).toEqual([OPEN]);
  });

  it('shows nobody a memory or a name they had not heard', async () => {
    await merge(same);
    expect(await seenBy(people.lina, { topic: 'Payments' })).toEqual([OPEN]);
    // Finding something here would tell her the other name exists.
    expect(await seenBy(people.lina, { topic: 'Payments revamp' })).toEqual([]);
  });

  it('is only for the owner, among topics the owner has heard of', async () => {
    const asMember = editor().previewMerge(scopeOf(people.omar), same);
    await expect(asMember).rejects.toMatchObject({ code: 'forbidden' });
    const { pair } = await editor().previewMerge(scopeOf(people.sara), same);
    await expect(editor().merge(scopeOf(people.omar), pair)).rejects.toMatchObject({
      code: 'forbidden',
    });

    await withAdmin((client) =>
      client.query(`UPDATE people SET role = 'owner' WHERE id = $1`, [people.lina]),
    );
    const unheard = editor().previewMerge(scopeOf(people.lina), same);
    await expect(unheard).rejects.toMatchObject({ code: 'not_found' });
  });

  it('compares new memories with those of the other name, and keeps the name that was used', async () => {
    await merge(same);
    await saidIn('later', [SARA, LINA], SARA.name, 'Zebra crossing.', 'Payments');

    const { records, entities } = await h.read();
    const later = records.find(({ content }) => content === 'Zebra crossing.');
    const named = entities.filter(({ id }) => later?.entityIds.includes(id));
    expect(named.map(({ canonicalName }) => canonicalName)).toEqual(['Payments']);

    // No meaning is this close, so only the topic can bring these together.
    const compared = await h.deps.systemStore.withSystemScope(workspaceId, async (tx) =>
      tx.findResolutionCandidates({
        entityIds: named.map(({ id }) => id),
        embedding: (await h.deps.embedder.embed(['anything']))[0] ?? new Float32Array(),
        minSimilarity: 2,
        limit: 10,
      }),
    );
    expect(compared.map(({ content }) => content)).toContain(SECRET);
  });

  it('forgets a name with its last memory, and keeps the others together', async () => {
    await saidIn('third', [SARA, OMAR], SARA.name, 'Pay is live.', 'Pay');
    await merge(same);
    await merge({ kind: 'topics', names: ['Pay', 'Payments revamp'] });

    const secret = (await h.read()).records.find(({ content }) => content === SECRET);
    await editor().forget(scopeOf(people.sara), {
      kind: 'memories',
      recordIds: [secret?.id ?? ''],
      words: [],
    });
    const names = (await h.read()).entities.map(({ canonicalName }) => canonicalName);
    expect(names.sort()).toEqual(['Pay', 'Payments']);
    expect(await seenBy(people.sara, { topic: 'Pay' })).toEqual(['Pay is live.', OPEN]);
  });
});
