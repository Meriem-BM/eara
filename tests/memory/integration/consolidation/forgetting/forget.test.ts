import { createMemoryEditor, createMemoryWriter, type ForgetRequest } from '@eara/memory';
import { ingestConversation, ingestTranscript } from '@memory/ingestion/ingest.ts';
import { withAdmin } from '@support/db.ts';
import {
  chat,
  launchDecision,
  launchMeeting,
  meeting,
  meetingAWeekLater,
  said,
} from '@support/fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
import { addIdentity, agentLog, makeOwner } from '@support/harnesses/workspace.ts';
import {
  people,
  scopeOf,
  type WriteHarness,
  workspaceId,
  writeHarness,
} from '@support/harnesses/write.ts';
import { beforeEach, describe, expect, it } from 'vitest';

// "Forget that": what was said is gone from everywhere memory kept it, only the people
// allowed to can do it, and nobody learns of what they can't see.

const lina = { name: 'Lina Haddad', telegram: '2002' };
const SALARY = 'My salary is 90k.';
const HOLIDAY = 'I am away in August.';
const salary = said({ kind: 'claim', quote: SALARY, speaker: lina.name, heldBy: lina.name });
const holiday = said({
  kind: 'status',
  quote: HOLIDAY,
  speaker: lina.name,
  heldBy: lina.name,
  entities: [],
});

let h: WriteHarness;
beforeEach(async () => {
  h = await writeHarness();
  await makeOwner(people.sara);
  await addIdentity(workspaceId, people.lina, lina.telegram, 'telegram');
});

const editor = () => createMemoryEditor(h.deps);
const memories = (recordIds: string[], words: string[] = []): ForgetRequest => ({
  kind: 'memories',
  recordIds,
  words,
});
const recordOf = async (content: string) => {
  const record = (await h.read()).records.find((each) => each.content === content);
  if (record === undefined) throw new Error('no such record');
  return record;
};

/** Every place in the workspace where this text still is, as "table.column". */
const placesHolding = (text: string) =>
  withAdmin(async (client) => {
    const columns = await client.query<{ table_name: string; column_name: string }>(
      `SELECT c.table_name, c.column_name FROM information_schema.columns c
       JOIN information_schema.tables t USING (table_schema, table_name)
       WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
         AND c.data_type IN ('text', 'jsonb', 'tsvector')`,
    );
    const places: string[] = [];
    for (const { table_name, column_name } of columns.rows) {
      const { rows } = await client.query(
        `SELECT 1 FROM "${table_name}" WHERE position($1 in "${column_name}"::text) > 0 LIMIT 1`,
        [text],
      );
      if (rows.length > 0) places.push(`${table_name}.${column_name}`);
    }
    return places;
  });

const linaTells = (...lines: string[]) =>
  ingestConversation(
    h.deps,
    scopeOf(people.lina),
    chat(
      'lina-dm',
      [lina],
      lines.map((text, minute) => [lina, text, minute]),
    ),
  );

/** A question Eara answered, as its run is kept. */
async function answered(personId: string, question: string, answer: string) {
  const id = h.deps.ids.uuid();
  await agentLog.startRun(scopeOf(personId), {
    id,
    surface: 'chat',
    origin: 'telegram',
    channelRef: null,
    question,
    model: 'agent@test',
    createdAt: h.deps.clock.now(),
    requestKey: null,
  });
  await agentLog.finishRun(scopeOf(personId), id, {
    status: 'completed',
    outcome: 'answered',
    answer,
    citations: [],
    steps: 1,
    inputTokens: 1,
    outputTokens: 1,
    costUsd: null,
    latencyMs: 1,
    finishedAt: h.deps.clock.now(),
  });
}

describe('forgetting a memory', () => {
  it('takes the words out of everywhere they were kept, and leaves the rest', async () => {
    h.extracts(salary, holiday);
    await linaTells(SALARY, HOLIDAY);
    const record = await recordOf(SALARY);
    await answered(people.lina, `Note: ${SALARY}`, `You told me: ${SALARY}`);
    expect(await placesHolding('salary')).not.toEqual([]);

    await editor().forget(scopeOf(people.lina), memories([record.id]));

    expect(await placesHolding('salary')).toEqual([]);
    const [episode] = (await h.read()).episodes;
    expect(episode?.content).toBe(
      `Lina Haddad: ${'█'.repeat(SALARY.length)}\nLina Haddad: ${HOLIDAY}`,
    );
    expect(await recordOf(HOLIDAY)).toMatchObject({ retractedAt: null });
    expect((await h.read()).sources).toMatchObject([{ quote: HOLIDAY }]);
  });

  it('a message still waiting to be read is dropped by its words, only for who wrote it', async () => {
    const writer = createMemoryWriter(h.deps);
    const { connectionId } = await writer.linkChannel(scopeOf(people.lina), {
      channel: 'telegram',
      externalRef: 'lina-dm',
    });
    const [message] = chat('lina-dm', [lina], [[lina, SALARY, 0]]).messages;
    if (message === undefined) throw new Error('no message');
    await writer.bufferMessage(
      { connectionId, workspaceId, ownerId: people.lina },
      {
        channel: 'telegram',
        threadExternalId: 'lina-dm',
        title: null,
        audience: [message.sender],
        message,
      },
    );

    await expect(
      editor().forget(scopeOf(people.sara), memories([], ['salary is 90k'])),
    ).rejects.toMatchObject({ code: 'not_found' });
    await editor().forget(scopeOf(people.lina), memories([], ['salary is 90k']));

    expect(await placesHolding('salary')).toEqual([]);
    const target = {
      workspaceId,
      connectionId,
      ownerId: people.lina,
      threadExternalId: 'lina-dm',
    };
    expect(await writer.drainThread(target)).toEqual({ processed: 0 });
  });

  it('a message already read, by its words: the memory it gave goes with it', async () => {
    h.extracts(salary, holiday);
    await linaTells(SALARY, HOLIDAY);

    await expect(
      editor().forget(scopeOf(people.sara), memories([], ['salary is 90k'])),
    ).rejects.toMatchObject({ code: 'not_found' });
    await editor().forget(scopeOf(people.lina), memories([], ['salary is 90k']));

    expect(await placesHolding('salary')).toEqual([]);
    expect(await recordOf(HOLIDAY)).toMatchObject({ retractedAt: null });
  });

  it('a short word is not cut out of messages still waiting to be read', async () => {
    h.extracts(said({ kind: 'claim', quote: 'yes', speaker: lina.name, heldBy: lina.name }));
    await linaTells('yes');
    const writer = createMemoryWriter(h.deps);
    const { connectionId } = await writer.linkChannel(scopeOf(people.lina), {
      channel: 'telegram',
      externalRef: 'lina-dm',
    });
    const [message] = chat('lina-dm', [lina], [[lina, 'yesterday was fine', 5]], 9).messages;
    if (message === undefined) throw new Error('no message');
    await writer.bufferMessage(
      { connectionId, workspaceId, ownerId: people.lina },
      {
        channel: 'telegram',
        threadExternalId: 'lina-dm',
        title: null,
        audience: [message.sender],
        message,
      },
    );

    await editor().forget(scopeOf(people.lina), memories([(await recordOf('yes')).id]));

    expect(await placesHolding('yesterday was fine')).toEqual(['inbound_messages.payload']);
  });

  it('a waiting message that says it again is dropped, not only covered', async () => {
    h.extracts(salary);
    await linaTells(SALARY);
    const writer = createMemoryWriter(h.deps);
    const { connectionId } = await writer.linkChannel(scopeOf(people.lina), {
      channel: 'telegram',
      externalRef: 'lina-dm',
    });
    const again = `remember: ${SALARY} Keep it quiet`;
    const [message] = chat('lina-dm', [lina], [[lina, again, 5]], 9).messages;
    if (message === undefined) throw new Error('no message');
    await writer.bufferMessage(
      { connectionId, workspaceId, ownerId: people.lina },
      {
        channel: 'telegram',
        threadExternalId: 'lina-dm',
        title: null,
        audience: [message.sender],
        message,
      },
    );

    await editor().forget(scopeOf(people.lina), memories([(await recordOf(SALARY)).id]));

    expect(await placesHolding('Keep it quiet')).toEqual([]);
  });

  it('a correction saved just before it is forgotten goes too', async () => {
    h.extracts(salary);
    await linaTells(SALARY);
    const { id } = await recordOf(SALARY);
    let corrected = false;
    const scopedStore: typeof h.deps.scopedStore = {
      ...h.deps.scopedStore,
      withScope: (scope, run) =>
        h.deps.scopedStore.withScope(scope, async (tx) => {
          const listChainVersions: typeof tx.listChainVersions = async (...asked) => {
            const versions = await tx.listChainVersions(...asked);
            if (!corrected) {
              corrected = true;
              await editor().correct(scopeOf(people.lina), {
                recordIds: [id],
                content: 'My salary is 95k.',
                channel: 'telegram',
              });
            }
            return versions;
          };
          return run({ ...tx, listChainVersions });
        }),
    };

    await createMemoryEditor({ ...h.deps, scopedStore }).forget(
      scopeOf(people.lina),
      memories([id]),
    );

    expect(await placesHolding('salary')).toEqual([]);
  });

  it("someone else's own question that holds the same words is left alone", async () => {
    h.extracts(salary);
    await linaTells(SALARY);
    await answered(people.sara, `Is this right? ${SALARY}`, 'I have no record of that.');

    await editor().forget(scopeOf(people.lina), memories([(await recordOf(SALARY)).id]));

    expect(await placesHolding('Is this right')).not.toEqual([]);
  });

  it("a team decision is the owner's to forget: a member is refused, and nothing changes", async () => {
    h.extracts(launchDecision);
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    const before = await h.read();
    const [decision] = before.records;

    await expect(
      editor().forget(scopeOf(people.lina), memories([decision?.id ?? ''])),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(await h.read()).toEqual(before);

    await editor().forget(scopeOf(people.sara), memories([decision?.id ?? '']));
    expect(await placesHolding('December 1')).toEqual([]);
  });

  it("what they can't see is not found, for the owner too", async () => {
    h.extracts(salary);
    await linaTells(SALARY);
    const { id } = await recordOf(SALARY);
    await expect(editor().forget(scopeOf(people.sara), memories([id]))).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await recordOf(SALARY)).toMatchObject({ retractedAt: null });
  });

  it("a version they can't see stays, and says nothing of itself", async () => {
    const moved = said({ quote: 'We moved the launch to January 20.', speaker: SARA.name });
    h.extracts(launchDecision, moved);
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('private', [LINA], [[SARA.name, 'We launch on December 1.']]),
    );
    h.resolves(({ existing }) => ({
      result: 'supersedes',
      targetId: existing[0]?.id ?? '',
      reason: 'moved',
    }));
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meetingAWeekLater('without-lina', [SARA, OMAR], [[SARA.name, moved.quote]]),
    );
    await makeOwner(people.lina);
    const first = await recordOf('We launch on December 1.');

    const result = await editor().forget(scopeOf(people.lina), memories([first.id]));

    expect(result).toEqual({ stillKnown: false });
    expect(await recordOf(moved.quote)).toMatchObject({ retractedAt: null });
  });
});

describe('forgetting a whole conversation', () => {
  it('its words are gone, for someone allowed to, found from one thing it said', async () => {
    h.extracts(launchDecision);
    await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
    const { id } = await recordOf(launchDecision.content);
    const request: ForgetRequest = { kind: 'conversation', itemId: id };

    await expect(editor().forget(scopeOf(people.lina), request)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await editor().previewForget(scopeOf(people.sara), request)).toMatchObject({
      kind: 'conversation',
      title: 'Fernway weekly',
    });
    await editor().forget(scopeOf(people.sara), request);

    expect(await placesHolding('December 1')).toEqual([]);
    expect(await placesHolding('Fernway is happy')).toEqual([]);
  });

  it('a chat that goes on is never forgotten whole', async () => {
    h.extracts(salary);
    await linaTells(SALARY, HOLIDAY);
    const { id } = await recordOf(SALARY);
    await expect(
      editor().forget(scopeOf(people.lina), { kind: 'conversation', itemId: id }),
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });
});
