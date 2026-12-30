import type { Receipt, RecordView } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { recordShown } from '@evals/common/setup/shown-items.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const receipt: Receipt = {
  type: 'record',
  id: testUuid(1),
  text: 'Decision: we launch on February 3.',
};
const commitment: RecordView = {
  id: testUuid(2),
  kind: 'commitment',
  content: 'Sara will send the contract.',
  attrs: {},
  assertedBy: null,
  heldBy: null,
  commitmentState: 'open',
  chainId: testUuid(3),
  saidAt: new Date('2026-12-01T00:00:00Z'),
  recordedAt: new Date('2026-12-01T00:00:00Z'),
  confidence: 0.9,
  current: true,
};

const unused = () => {
  throw new Error('not used here');
};
const reader: MemoryReader = {
  find: unused,
  listRecords: async () => [commitment],
  recordCounts: unused,
  recordHistory: unused,
  meetingContext: unused,
  meetingRecap: unused,
  callsWithGuests: unused,
  callTranscript: unused,
  matchParticipants: unused,
  findPeopleByEmail: unused,
  member: unused,
  search: async () => [receipt],
  cite: unused,
  projectState: unused,
  briefingFacts: unused,
  personalExport: unused,
};

describe('recordShown', () => {
  it("keeps what the agent's tools were shown, once each, until taken", async () => {
    const shown = recordShown(reader);
    const scope = { workspaceId: testUuid(9), personId: testUuid(8) };

    await shown.reader.search(scope, {
      searchText: 'launch',
      entities: [],
      people: [],
      kinds: [],
      timeRef: {},
      wantsHistory: false,
      wantsWording: false,
    });
    await shown.reader.listRecords(scope, {
      kind: 'commitment',
      entityName: null,
      includeHistory: false,
    });
    await shown.reader.listRecords(scope, {
      kind: 'commitment',
      entityName: null,
      includeHistory: false,
    });

    expect(shown.take()).toEqual([
      { id: receipt.id, type: 'record', text: receipt.text },
      { id: commitment.id, type: 'record', text: commitment.content },
    ]);
    expect(shown.take()).toEqual([]);
  });
});
