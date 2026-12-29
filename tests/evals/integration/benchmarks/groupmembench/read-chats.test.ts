import { removeWorkspace } from '@eara/db/seed';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import { chatsOf, peopleOf } from '@evals/benchmarks/groupmembench/chats.ts';
import { readGroupChats } from '@evals/benchmarks/groupmembench/read-chats.ts';
import { channelsIn } from '@evals/benchmarks/groupmembench/source.ts';
import type { GroupMessage } from '@evals/benchmarks/schemas/groupmembench.ts';
import { scopeIn } from '@evals/common/utils/people.ts';
import { ownerUrl } from '@support/db.ts';
import { stores } from '@support/harnesses/workspace.ts';
import { fakeEmbedder, fakeExtractor, fakeResolver } from '@support/mocks/models.ts';
import { fixedClock } from '@support/mocks/runtime.ts';
import { afterAll, expect, it } from 'vitest';

const message = (id: string, author: string, content: string): GroupMessage => ({
  msg_node: id,
  content,
  author,
  role: 'Nurse',
  timestamp: '2025-06-29T09:00:00',
  reply_to: null,
  phase_name: 'Planning',
  topic: 'Rota',
});

const channels = channelsIn(
  JSON.stringify({
    Ward: [message('M1', 'User_1', 'The night rota starts on Monday.')],
    Finance: [message('M2', 'User_2', 'The scanner budget was refused.')],
  }),
);

let workspaceId: string | undefined;
afterAll(async () => {
  if (workspaceId !== undefined) await removeWorkspace(ownerUrl, workspaceId);
});

it('reads each chat once, and shows it only to the people in it', async () => {
  let reads = 0;
  const clock = fixedClock(new Date('2025-06-29T09:00:00Z'));
  const deps = {
    ...stores,
    clock,
    ids: { uuid: () => crypto.randomUUID() },
    embedder: fakeEmbedder(),
    resolver: fakeResolver(() => ({ result: 'new', reason: 'test' })),
    extractor: fakeExtractor(() => {
      reads += 1;
      return { records: [] };
    }),
  };
  const wiring = {
    clock,
    adminUrl: ownerUrl,
    write: createMemoryWriter(deps),
    versions: { extractor: 'e', resolver: 'r', embedder: 'm', agent: 'a' },
  };
  const chats = {
    name: 'group chats test',
    people: peopleOf(channels),
    chats: chatsOf(channels, 'private'),
  };

  const workspace = await readGroupChats(wiring, chats);
  workspaceId = workspace.id;
  await readGroupChats(wiring, chats);
  expect(reads).toBe(2);

  const reader = createMemoryReader(deps);
  const seenBy = async (name: string) => {
    const person = workspace.byName.get(name);
    if (person === undefined) throw new Error(`${name} is missing`);
    const plan = {
      searchText: 'scanner budget night rota',
      entities: [],
      people: [],
      kinds: [],
      timeRef: {},
      wantsHistory: false,
      wantsWording: true,
    };
    return JSON.stringify(await reader.find(scopeIn(workspace.id, person), plan));
  };
  expect(await seenBy('User_2')).toContain('scanner budget');
  expect(await seenBy('User_1')).toContain('night rota');
  expect(await seenBy('User_1')).not.toContain('scanner budget');
});
