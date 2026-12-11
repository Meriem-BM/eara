import type { TranscriptInput } from '@eara/core';
import { indexMeetings, type MeetingIndex } from '@eara/db/meetings';
import { removeWorkspace, type SeededPerson, seedFernway, stableUuid } from '@eara/db/seed';
import { restoreWorkspace, snapshotWorkspace } from '@eara/db/snapshot';
import type { ModelCallLog } from '@eara/llm';
import type { Fixtures } from '../fixtures/load.ts';
import type { EvalQuestion } from '../fixtures/questions.ts';
import type { QuestionRun, RecallResult } from '../scoring/metrics.ts';
import type { EvalWiring } from '../wiring.ts';
import { ingestKey, loadSnapshot, saveSnapshot } from './cache.ts';

// One eval run: a fresh workspace, each meeting ingested at the moment it ended (so
// recorded_at is its story date and as-of questions mean something), then every
// question asked on the day after the last meeting. Ingest is reused from a snapshot
// when nothing that shapes it changed (see cache.ts).

const EVAL_WORKSPACE = { id: stableUuid('workspace:fernway-eval'), name: 'Fernway (evals)' };
/** "Today" for every question: the day after M6. */
const ASK_DAY = new Date('2026-12-04T12:00:00Z');

export interface RunOptions {
  questions: readonly EvalQuestion[];
  /** Also judge extraction recall against the hand labels. */
  recall: boolean;
  /** Also grade answers with the judge (the leak gate doesn't need it). */
  grade: boolean;
  /** Ingest even if a snapshot for the same inputs exists. */
  freshIngest: boolean;
  /** Called after each question, for progress output. */
  onQuestion?: (run: QuestionRun) => void;
}

export interface RunOutput {
  runs: QuestionRun[];
  recall: RecallResult[] | null;
  /** The ingest snapshot key, and whether this run reused it. */
  ingest: { key: string; reused: boolean };
  modelCalls: { ingest: ModelCallLog[]; ask: ModelCallLog[]; judge: ModelCallLog[] };
}

const endOf = (meeting: TranscriptInput) =>
  new Date(Date.parse(meeting.startedAt) + Math.max(...meeting.turns.map((turn) => turn.endMs)));

export async function runEval(
  wiring: EvalWiring,
  fixtures: Fixtures,
  options: RunOptions,
): Promise<RunOutput> {
  const { extractor, resolver, embedder } = wiring.versions;
  const key = ingestKey(fixtures, { extractor, resolver, embedder });
  const snapshot = options.freshIngest ? null : loadSnapshot(key);
  if (snapshot === null) {
    await removeWorkspace(wiring.adminUrl, EVAL_WORKSPACE.id);
  } else {
    await restoreWorkspace(wiring.adminUrl, snapshot);
  }
  // Idempotent: after a restore it only returns the people, whose ids are stable.
  const { people } = await seedFernway(wiring.adminUrl, EVAL_WORKSPACE);
  const byName = new Map(people.map((person) => [person.name, person]));
  const byDisplayName = new Map(people.map((person) => [person.displayName, person]));

  if (snapshot === null) {
    for (const meeting of fixtures.meetings) {
      wiring.clock.set(endOf(meeting));
      await wiring.write.ingestTranscript(scopeOf(uploaderOf(meeting, byDisplayName)), meeting);
    }
    saveSnapshot(key, await snapshotWorkspace(wiring.adminUrl, EVAL_WORKSPACE.id));
  }
  const ingestCalls = wiring.takeModelCalls();
  const index = await indexMeetings(wiring.adminUrl, EVAL_WORKSPACE.id);

  wiring.clock.set(ASK_DAY);
  const runs: QuestionRun[] = [];
  const judgeCalls: ModelCallLog[] = [];
  const askCalls: ModelCallLog[] = [];
  for (const question of options.questions) {
    const asker = byName.get(question.askedBy);
    if (asker === undefined) throw new Error(`question ${question.id}: unknown asker`);
    wiring.takeShownItems();
    const started = performance.now();
    const answer = await wiring.read.ask(
      scopeOf(asker),
      { question: question.question, ...(question.asOf ? { asOf: new Date(question.asOf) } : {}) },
      'eval',
    );
    const latencyMs = Math.round(performance.now() - started);
    const shown = wiring.takeShownItems();
    askCalls.push(...wiring.takeModelCalls());

    const reference = question.expected.reference;
    const judged =
      options.grade && !answer.abstained && reference !== undefined
        ? await wiring.judge.gradeAnswer({
            question: question.question,
            reference,
            answer: answer.answer,
          })
        : null;
    judgeCalls.push(...wiring.takeModelCalls());

    const run: QuestionRun = {
      question,
      attended: attendedBy(asker, fixtures.meetings),
      answer: answer.answer,
      abstained: answer.abstained,
      shown: shown.map((item) => ({
        id: item.id,
        type: item.type,
        meetings: index.sourceMeetings.get(item.id) ?? [],
        firstLine: item.text.split('\n')[0] ?? '',
      })),
      citedMeetings: answer.citations.map(
        (citation) => index.threadMeeting.get(citation.source.threadId) ?? 'unknown',
      ),
      latencyMs,
      judged,
    };
    runs.push(run);
    options.onQuestion?.(run);
  }

  const recall = options.recall ? await judgeRecall(wiring, fixtures, index) : null;
  judgeCalls.push(...wiring.takeModelCalls());
  return {
    runs,
    recall,
    ingest: { key, reused: snapshot !== null },
    modelCalls: { ingest: ingestCalls, ask: askCalls, judge: judgeCalls },
  };
}

async function judgeRecall(
  wiring: EvalWiring,
  fixtures: Fixtures,
  index: MeetingIndex,
): Promise<RecallResult[]> {
  const results: RecallResult[] = [];
  for (const [meeting, labels] of fixtures.labels) {
    const records = index.recordsByMeeting.get(meeting) ?? [];
    const found = records.length === 0 ? [] : await wiring.judge.matchLabels(labels, records);
    results.push({ meeting, labels: labels.length, found });
  }
  return results;
}

const scopeOf = (person: SeededPerson) => ({
  workspaceId: EVAL_WORKSPACE.id,
  personId: person.personId,
});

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

const attendedBy = (person: SeededPerson, meetings: readonly TranscriptInput[]) =>
  new Set(
    meetings
      .filter((meeting) =>
        meeting.attendees.some((attendee) => attendee.name === person.displayName),
      )
      .map((meeting) => meeting.externalId),
  );
