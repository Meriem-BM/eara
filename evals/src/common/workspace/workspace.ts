import type { TranscriptInput } from '@eara/core';
import { removeWorkspace, type SeededPerson, seedFernway } from '@eara/db/seed';
import { restoreWorkspace, snapshotWorkspace } from '../setup/database/snapshot.ts';
import type { AskedCompany } from '../types/company.ts';
import type { Dataset } from '../types/dataset.ts';
import type { EvalWiring } from '../types/wiring.ts';
import type { EvalWorkspace } from '../types/workspace.ts';
import { scopeIn } from '../utils/people.ts';
import { ingestKey, loadSnapshot, saveSnapshot } from './saved-ingest.ts';

// The workspace an eval asks in: every meeting read at the moment it ended, or the saved result of
// that when nothing that shapes it changed.

export async function prepareWorkspace(
  wiring: EvalWiring,
  dataset: Dataset,
  { workspace, askDay, people: members }: AskedCompany,
  freshIngest: boolean,
): Promise<EvalWorkspace> {
  const key = ingestKey(dataset, members, wiring.versions);
  const saved = freshIngest ? null : loadSnapshot(key);
  if (saved === null) await removeWorkspace(wiring.adminUrl, workspace.id);
  else await restoreWorkspace(wiring.adminUrl, saved);

  // Idempotent: after a restore it only returns the people, whose ids are stable.
  const { people } = await seedFernway(wiring.adminUrl, workspace, members);
  let snapshot = saved;
  if (snapshot === null) {
    await ingestMeetings(wiring, workspace.id, dataset.meetings, people);
    snapshot = await snapshotWorkspace(wiring.adminUrl, workspace.id);
    saveSnapshot(key, snapshot);
  }

  const asIngested = snapshot;
  return {
    id: workspace.id,
    askDay: new Date(askDay),
    ingest: { key, reused: saved !== null },
    byName: new Map(people.map((person) => [person.name, person])),
    restore: () => restoreWorkspace(wiring.adminUrl, asIngested),
  };
}

async function ingestMeetings(
  { clock, write }: EvalWiring,
  workspaceId: string,
  meetings: readonly TranscriptInput[],
  people: readonly SeededPerson[],
): Promise<void> {
  for (const meeting of meetings) {
    clock.set(endOf(meeting));
    await write.ingestTranscript(scopeIn(workspaceId, uploaderOf(meeting, people)), meeting);
  }
}

const endOf = ({ startedAt, turns }: TranscriptInput) =>
  new Date(Date.parse(startedAt) + Math.max(...turns.map(({ endMs }) => endMs)));

/** The first attendee with an account: whoever's calendar the recording came from. */
function uploaderOf(
  { externalId, attendees }: TranscriptInput,
  people: readonly SeededPerson[],
): SeededPerson {
  for (const { name } of attendees) {
    const person = people.find(({ displayName }) => displayName === name);
    if (person?.userId != null) return person;
  }
  throw new Error(`meeting ${externalId}: no attendee is a member`);
}
