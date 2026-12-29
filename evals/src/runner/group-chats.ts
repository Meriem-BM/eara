import { type FernwayPerson, type SeededPerson, seedFernway, stableUuid } from '@eara/db/seed';
import { clearAgentRuns } from '../database/agent-runs.ts';
import { lastReadIn } from '../database/chats.ts';
import type { ChatBatch } from '../datasets/public/groupmembench/chats.ts';
import type { GroupQuestion } from '../datasets/public/groupmembench/source.ts';
import type { EvalWiring } from '../wiring.ts';
import { ingestKey } from './cache.ts';
import { scopeIn } from './workspace.ts';

// A workspace that reads a benchmark's group chats, then answers questions about them.

export interface GroupWorkspace {
  id: string;
  byName: Map<string, SeededPerson>;
  /** When the last message was sent. */
  askAt: Date;
}

type Reading = Pick<EvalWiring, 'write' | 'clock' | 'adminUrl' | 'versions'>;

/**
 * Reads every chat, one batch of each at a time. The workspace is its own save: a run that
 * stopped goes on from there, and one that finished isn't paid for again until something that
 * shapes memory changes.
 */
export async function readGroupChats(
  wiring: Reading,
  {
    name,
    people,
    chats,
  }: {
    name: string;
    people: readonly FernwayPerson[];
    chats: readonly ChatBatch[][];
  },
): Promise<GroupWorkspace> {
  const { extractor, resolver, embedder } = wiring.versions;
  const key = ingestKey({ meetings: chats }, people, { extractor, resolver, embedder });
  const id = stableUuid(`workspace:${name}:${key}`);
  const seeded = await seedFernway(wiring.adminUrl, { id, name }, people);
  const byName = new Map(seeded.people.map((person) => [person.name, person]));

  const lastRead = await lastReadIn(wiring.adminUrl, id);
  const isRead = ({ input, startsAt }: ChatBatch) => {
    const last = lastRead.get(input.externalId);
    return last !== undefined && startsAt <= last;
  };
  const rounds = Math.max(0, ...chats.map((chat) => chat.length));
  for (let round = 0; round < rounds; round += 1) {
    const batches = chats.flatMap((chat) => chat[round] ?? []);
    await readTogether(
      wiring,
      id,
      byName,
      batches.filter((batch) => !isRead(batch)),
    );
    process.stdout.write(`\rread ${round + 1} of ${rounds}`);
  }
  process.stdout.write('\n');
  return { id, byName, askAt: latest(chats.flat()) };
}

/** Each is from another chat, so none waits for what the others say. */
async function readTogether(
  wiring: Reading,
  workspaceId: string,
  byName: GroupWorkspace['byName'],
  batches: readonly ChatBatch[],
): Promise<void> {
  if (batches.length === 0) return;
  wiring.clock.set(latest(batches));
  const saves = await Promise.allSettled(
    batches.map(({ readBy, input }) =>
      wiring.write.ingestConversation(scopeIn(workspaceId, personIn(byName, readBy)), input),
    ),
  );
  // Thrown only once the others are saved, so they aren't paid for twice.
  const failed = saves.find((save) => save.status === 'rejected');
  if (failed !== undefined) throw failed.reason;
}

/** One question, asked by the person the benchmark names, who has asked nothing before. */
export async function askInGroup(
  wiring: Pick<EvalWiring, 'ask' | 'clock' | 'adminUrl'>,
  { id, byName, askAt }: GroupWorkspace,
  { question, asking_user_id: asker }: Pick<GroupQuestion, 'question' | 'asking_user_id'>,
): Promise<{ answer: string; abstained: boolean }> {
  wiring.clock.set(askAt);
  await clearAgentRuns(wiring.adminUrl, id);
  const { answer, abstained } = await wiring.ask(scopeIn(id, personIn(byName, asker)), {
    question,
  });
  return { answer, abstained };
}

function personIn(byName: GroupWorkspace['byName'], name: string): SeededPerson {
  const person = byName.get(name);
  if (person === undefined) throw new Error(`${name} isn't in this workspace`);
  return person;
}

const latest = (batches: readonly ChatBatch[]) =>
  new Date(Math.max(...batches.map(({ endsAt }) => endsAt.getTime())));
