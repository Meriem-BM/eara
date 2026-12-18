import type { TranscriptInput } from '@eara/core';
import { removeWorkspace, type SeededPerson, seedFernway, stableUuid } from '@eara/db/seed';
import type { ModelCallLog } from '@eara/llm';
import { indexMeetings, type MeetingIndex } from '../database/meetings.ts';
import { restoreWorkspace, snapshotWorkspace } from '../database/snapshot.ts';
import type { Fixtures } from '../fixtures/load.ts';
import type { EvalQuestion } from '../fixtures/questions.ts';
import type { QuestionRun, RecallResult } from '../scoring/metrics.ts';
import type { Evidence } from '../scoring/retrieval.ts';
import type { EvalWiring } from '../wiring.ts';
import {
  type EvidenceMap,
  evidenceKey,
  evidencePlan,
  ingestKey,
  loadEvidence,
  loadSnapshot,
  saveEvidence,
  saveSnapshot,
} from './cache.ts';

// One eval run: a fresh workspace, each meeting ingested at the moment it ended (so
// recorded_at is its story date and as-of questions mean something), then every
// question asked on the day after the last meeting. Ingest is reused from a snapshot
// when nothing that shapes it changed (see cache.ts).

const EVAL_WORKSPACE = { id: stableUuid('workspace:fernway-eval'), name: 'Fernway (evals)' };
/** "Today" for every question: the day after M6. */
const ASK_DAY = new Date('2026-12-04T12:00:00Z');

export interface RunOptions {
  questions: readonly EvalQuestion[];
  /** Judge the hand labels against stored records when no map is cached for this ingest. */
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
  /** From the evidence map: null when there is none. */
  recall: RecallResult[] | null;
  /** True when there was no evidence map, so retrieval metrics were skipped. */
  evidenceSkipped: boolean;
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
  const mapKey = evidenceKey(key, wiring.judge.recallVersion, fixtures.labels);
  const cached = loadEvidence(mapKey);
  const plan = evidencePlan({
    ingested: snapshot === null,
    cached: cached !== null,
    recall: options.recall,
  });
  let evidenceMap: EvidenceMap | null = plan === 'reuse' ? cached : null;
  if (plan === 'judge') {
    evidenceMap = await judgeEvidence(wiring, fixtures, index);
    saveEvidence(mapKey, evidenceMap);
  }
  const labelJudgeCalls = wiring.takeModelCalls();

  wiring.clock.set(ASK_DAY);
  const runs: QuestionRun[] = [];
  const judgeCalls: ModelCallLog[] = [...labelJudgeCalls];
  const askCalls: ModelCallLog[] = [];
  for (const question of options.questions) {
    const asker = byName.get(question.askedBy);
    if (asker === undefined) throw new Error(`question ${question.id}: unknown asker`);
    wiring.takeShownItems();
    wiring.takePlan();
    wiring.takeAgentRun();
    const started = performance.now();
    const answer = await wiring.ask(scopeOf(asker), {
      question: question.question,
      ...(question.asOf ? { asOf: new Date(question.asOf) } : {}),
    });
    const latencyMs = Math.round(performance.now() - started);
    const shown = wiring.takeShownItems();
    const searchPlan = wiring.takePlan();
    const agentRun = wiring.takeAgentRun();
    askCalls.push(...wiring.takeModelCalls());

    const reference = question.expected.reference;
    const judged =
      options.grade && !answer.abstained && reference !== undefined
        ? await wiring.judge.gradeAnswer({
            question: question.question,
            reference,
            answer: answer.answer,
            citations: answer.citations.map((citation, position) => ({
              index: position,
              itemId: citation.id,
              quote: citation.quote,
            })),
            shown: shown.map((item) => ({ id: item.id, type: item.type, text: item.text })),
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
      evidence: evidenceMap === null ? null : evidenceOf(question, evidenceMap, index),
      judged,
      plan: searchPlan,
      agent: agentRun,
    };
    runs.push(run);
    options.onQuestion?.(run);
  }

  return {
    runs,
    recall: evidenceMap === null ? null : recallOf(fixtures, evidenceMap),
    evidenceSkipped: evidenceMap === null,
    ingest: { key, reused: snapshot !== null },
    modelCalls: { ingest: ingestCalls, ask: askCalls, judge: judgeCalls },
  };
}

/** Which stored records express each hand label: judged once per ingest and matching model. */
async function judgeEvidence(
  wiring: EvalWiring,
  fixtures: Fixtures,
  index: MeetingIndex,
): Promise<EvidenceMap> {
  const map: EvidenceMap = new Map();
  for (const [meeting, labels] of fixtures.labels) {
    const records = index.recordsByMeeting.get(meeting) ?? [];
    const matches =
      records.length === 0
        ? labels.map((label) => ({ labelId: label.id, recordIds: [] }))
        : await wiring.judge.matchLabels(labels, records);
    for (const match of matches) map.set(match.labelId, match.recordIds);
  }
  return map;
}

/** Extraction recall: a label is found when some record expresses it. */
const recallOf = (fixtures: Fixtures, map: EvidenceMap): RecallResult[] =>
  [...fixtures.labels].map(([meeting, labels]) => ({
    meeting,
    labels: labels.length,
    found: labels.filter((label) => (map.get(label.id) ?? []).length > 0).map((label) => label.id),
  }));

const evidenceOf = (question: EvalQuestion, map: EvidenceMap, index: MeetingIndex): Evidence[] =>
  question.expected.evidence.map((label) => {
    const recordIds = map.get(label) ?? [];
    return {
      label,
      recordIds,
      episodeIds: [...new Set(recordIds.flatMap((id) => index.recordEpisodes.get(id) ?? []))],
    };
  });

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
