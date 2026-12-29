import { seedFernway, stableUuid } from '@eara/db/seed';
import { lastReadIn } from '../../common/setup/database/chats.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { personIn, scopeIn } from '../../common/utils/people.ts';
import { ingestKey } from '../../common/workspace/saved-ingest.ts';
import type { ChatBatch, GroupChats, GroupWorkspace } from '../types/groupmembench.ts';

// A workspace that has read a benchmark's group chats.

type Reading = Pick<EvalWiring, 'write' | 'clock' | 'adminUrl' | 'versions'>;

/** Reads every chat, one batch of each at a time. A run that stopped goes on from there. */
export async function readGroupChats(
  wiring: Reading,
  { name, people, chats }: GroupChats,
): Promise<GroupWorkspace> {
  const key = ingestKey({ meetings: chats }, people, wiring.versions);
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
      wiring.write.ingestConversation(scopeIn(workspaceId, personIn({ byName }, readBy)), input),
    ),
  );
  // Thrown only once the others are saved, so they aren't paid for twice.
  const failed = saves.find((save) => save.status === 'rejected');
  if (failed !== undefined) throw failed.reason;
}

const latest = (batches: readonly ChatBatch[]) =>
  new Date(Math.max(...batches.map(({ endsAt }) => endsAt.getTime())));
