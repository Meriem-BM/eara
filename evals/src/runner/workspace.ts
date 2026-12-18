import type { Scope, TranscriptInput } from '@eara/core';
import { removeWorkspace, type SeededPerson, seedFernway, stableUuid } from '@eara/db/seed';
import { restoreWorkspace, snapshotWorkspace } from '../database/snapshot.ts';
import type { Fixtures } from '../fixtures/load.ts';
import type { EvalWiring } from '../wiring.ts';
import { ingestKey, loadSnapshot, saveSnapshot } from './cache.ts';

// The Fernway workspace every eval asks in: each meeting ingested at the moment it
// ended (so recorded_at is its story date and as-of questions mean something), or
// restored from a snapshot when nothing that shapes ingest changed (see cache.ts).

export const EVAL_WORKSPACE = { id: stableUuid('workspace:fernway-eval'), name: 'Fernway (evals)' };
/** "Today" for every question: the day after M6. */
export const ASK_DAY = new Date('2026-12-04T12:00:00Z');

export interface EvalWorkspace {
  /** The ingest snapshot key, and whether this run reused it. */
  ingest: { key: string; reused: boolean };
  byName: Map<string, SeededPerson>;
}

export async function prepareWorkspace(
  wiring: EvalWiring,
  fixtures: Fixtures,
  freshIngest: boolean,
): Promise<EvalWorkspace> {
  const { extractor, resolver, embedder } = wiring.versions;
  const key = ingestKey(fixtures, { extractor, resolver, embedder });
  const snapshot = freshIngest ? null : loadSnapshot(key);
  if (snapshot === null) {
    await removeWorkspace(wiring.adminUrl, EVAL_WORKSPACE.id);
  } else {
    await restoreWorkspace(wiring.adminUrl, snapshot);
  }
  // Idempotent: after a restore it only returns the people, whose ids are stable.
  const { people } = await seedFernway(wiring.adminUrl, EVAL_WORKSPACE);
  const byDisplayName = new Map(people.map((person) => [person.displayName, person]));
  if (snapshot === null) {
    for (const meeting of fixtures.meetings) {
      wiring.clock.set(endOf(meeting));
      await wiring.write.ingestTranscript(scopeOf(uploaderOf(meeting, byDisplayName)), meeting);
    }
    saveSnapshot(key, await snapshotWorkspace(wiring.adminUrl, EVAL_WORKSPACE.id));
  }
  return {
    ingest: { key, reused: snapshot !== null },
    byName: new Map(people.map((person) => [person.name, person])),
  };
}

export const scopeOf = (person: SeededPerson): Scope => ({
  workspaceId: EVAL_WORKSPACE.id,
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
