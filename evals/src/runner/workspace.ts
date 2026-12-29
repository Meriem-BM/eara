import type { Scope, TranscriptInput } from '@eara/core';
import { removeWorkspace, type SeededPerson, seedFernway } from '@eara/db/seed';
import { restoreWorkspace, snapshotWorkspace } from '../database/snapshot.ts';
import type { Company } from '../datasets/company.ts';
import type { Dataset } from '../datasets/load.ts';
import type { EvalWiring } from '../wiring.ts';
import { ingestKey, loadSnapshot, saveSnapshot } from './cache.ts';

// The company's workspace every eval asks in: each meeting ingested at the moment it
// ended (so recorded_at is its story date and as-of questions mean something), or
// restored from a snapshot when nothing that shapes ingest changed (see cache.ts).

export interface EvalWorkspace {
  id: string;
  /** "Today" for every question and case: the day after the company's last meeting. */
  askDay: Date;
  /** The ingest snapshot key, and whether this run reused it. */
  ingest: { key: string; reused: boolean };
  byName: Map<string, SeededPerson>;
  /** Puts its memory back as it was, after a case that changed it. */
  restore(): Promise<void>;
}

export async function prepareWorkspace(
  wiring: EvalWiring,
  dataset: Dataset,
  company: Pick<Company, 'workspace' | 'askDay' | 'people'>,
  freshIngest: boolean,
): Promise<EvalWorkspace> {
  const { workspace } = company;
  const { extractor, resolver, embedder } = wiring.versions;
  const key = ingestKey(dataset, company.people, { extractor, resolver, embedder });
  const saved = freshIngest ? null : loadSnapshot(key);
  if (saved === null) {
    await removeWorkspace(wiring.adminUrl, workspace.id);
  } else {
    await restoreWorkspace(wiring.adminUrl, saved);
  }
  // Idempotent: after a restore it only returns the people, whose ids are stable.
  const { people } = await seedFernway(wiring.adminUrl, workspace, company.people);
  const byDisplayName = new Map(people.map((person) => [person.displayName, person]));
  if (saved === null) {
    for (const meeting of dataset.meetings) {
      wiring.clock.set(endOf(meeting));
      const uploader = uploaderOf(meeting, byDisplayName);
      await wiring.write.ingestTranscript(scopeIn(workspace.id, uploader), meeting);
    }
  }
  const snapshot = saved ?? (await snapshotWorkspace(wiring.adminUrl, workspace.id));
  if (saved === null) saveSnapshot(key, snapshot);
  return {
    id: workspace.id,
    askDay: new Date(company.askDay),
    ingest: { key, reused: saved !== null },
    byName: new Map(people.map((person) => [person.name, person])),
    restore: () => restoreWorkspace(wiring.adminUrl, snapshot),
  };
}

export const scopeIn = (workspaceId: string, person: SeededPerson): Scope => ({
  workspaceId,
  personId: person.personId,
});

const endOf = (meeting: TranscriptInput) =>
  new Date(Date.parse(meeting.startedAt) + Math.max(...meeting.turns.map((turn) => turn.endMs)));

/** The first attendee with an account: whoever's calendar the recording came from. */
function uploaderOf(
  meeting: TranscriptInput,
  byDisplayName: Map<string, SeededPerson>,
): SeededPerson {
  for (const attendee of meeting.attendees) {
    const person = byDisplayName.get(attendee.name);
    if (person?.userId != null) return person;
  }
  throw new Error(`meeting ${meeting.externalId}: no attendee is a member`);
}
