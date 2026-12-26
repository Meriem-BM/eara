import type { TranscriptInput } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import type { CallLog } from '@eara/prompts';
import { clearAgentRuns } from '../database/agent-runs.ts';
import { indexMeetings, type MeetingIndex } from '../database/meetings.ts';
import type { Company } from '../fixtures/company.ts';
import type { Fixtures } from '../fixtures/load.ts';
import type { EvalQuestion } from '../fixtures/questions.ts';
import type { RecordCheck } from '../judge/judge.ts';
import type { MemoryQuality, QuestionRun, RecallResult } from '../scoring/metrics.ts';
import type { Evidence } from '../scoring/retrieval.ts';
import type { EvalWiring } from '../wiring.ts';
import {
  checksKey,
  type EvidenceMap,
  evidenceKey,
  evidencePlan,
  loadChecks,
  loadEvidence,
  saveChecks,
  saveEvidence,
} from './cache.ts';
import { type EvalWorkspace, prepareWorkspace, scopeIn } from './workspace.ts';

// One eval run: the Fernway workspace (see workspace.ts) prepared once, then each question
// asked on the day after the last meeting, with no earlier turns of its own.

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
  /** Judged with the evidence map: null when there is none. */
  quality: MemoryQuality | null;
  /** True when there was no evidence map, so retrieval metrics were skipped. */
  evidenceSkipped: boolean;
  /** The ingest snapshot key, and whether this run reused it. */
  ingest: { key: string; reused: boolean };
  modelCalls: { ingest: CallLog[]; ask: CallLog[]; judge: CallLog[] };
}

/** What every question needs, prepared once: the workspace, and which records hold each label. */
export interface EvalSession {
  workspace: EvalWorkspace;
  byName: EvalWorkspace['byName'];
  index: MeetingIndex;
  evidenceMap: EvidenceMap | null;
  /** What the judge said of each record. Null when it wasn't asked. */
  checks: RecordCheck[] | null;
  ingest: EvalWorkspace['ingest'];
  /** Model calls made preparing it: the ingest, and the label judging. */
  ingestCalls: CallLog[];
  labelJudgeCalls: CallLog[];
}

export async function prepareEval(
  wiring: EvalWiring,
  fixtures: Fixtures,
  company: Company,
  options: Pick<RunOptions, 'recall' | 'freshIngest'>,
): Promise<EvalSession> {
  const workspace = await prepareWorkspace(wiring, fixtures, company, options.freshIngest);
  const { ingest, byName } = workspace;
  const ingestCalls = wiring.takeModelCalls();
  const index = await indexMeetings(wiring.adminUrl, workspace.id);
  const mapKey = evidenceKey(ingest.key, wiring.judge.recallVersion, fixtures.labels);
  const cached = loadEvidence(mapKey);
  const plan = evidencePlan({
    ingested: !ingest.reused,
    cached: cached !== null,
    recall: options.recall,
  });
  let evidenceMap: EvidenceMap | null = plan === 'reuse' ? cached : null;
  if (plan === 'judge') {
    evidenceMap = await judgeEvidence(wiring, fixtures, index);
    saveEvidence(mapKey, evidenceMap);
  }
  const checks = await recordChecks(wiring, fixtures, index, ingest, options.recall);
  const labelJudgeCalls = wiring.takeModelCalls();
  return { workspace, byName, index, evidenceMap, checks, ingest, ingestCalls, labelJudgeCalls };
}

/** One question, asked on the story day with a clean run log, and graded when asked to. */
export async function askQuestion(
  wiring: EvalWiring,
  fixtures: Fixtures,
  session: EvalSession,
  question: EvalQuestion,
  grade: boolean,
): Promise<{ run: QuestionRun; askCalls: CallLog[]; judgeCalls: CallLog[] }> {
  const asker = session.byName.get(question.askedBy);
  if (asker === undefined) throw new Error(`question ${question.id}: unknown asker`);
  wiring.clock.set(session.workspace.askDay);
  await clearAgentRuns(wiring.adminUrl, session.workspace.id);
  wiring.takeShownItems();
  wiring.takeAgentRun();
  const started = performance.now();
  const answer = await wiring.ask(scopeIn(session.workspace.id, asker), {
    question: question.question,
    ...(question.asOf ? { asOf: new Date(question.asOf) } : {}),
  });
  const latencyMs = Math.round(performance.now() - started);
  const shown = wiring.takeShownItems();
  const agentRun = wiring.takeAgentRun();
  const askCalls = wiring.takeModelCalls();

  const reference = question.expected.reference;
  const judged =
    grade && !answer.abstained && reference !== undefined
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
  const judgeCalls = wiring.takeModelCalls();
  const { index, evidenceMap } = session;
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
      ({ source }) => (source && index.threadMeeting.get(source.threadId)) ?? 'unknown',
    ),
    latencyMs,
    evidence: evidenceMap === null ? null : evidenceOf(question, evidenceMap, index),
    judged,
    agent: agentRun,
  };
  return { run, askCalls, judgeCalls };
}

/** Every question in turn (the leak gate); `pnpm evals` asks them through Promptfoo. */
export async function runEval(
  wiring: EvalWiring,
  fixtures: Fixtures,
  company: Company,
  options: RunOptions,
): Promise<RunOutput> {
  const session = await prepareEval(wiring, fixtures, company, options);
  const runs: QuestionRun[] = [];
  const askCalls: CallLog[] = [];
  const judgeCalls: CallLog[] = [...session.labelJudgeCalls];
  for (const question of options.questions) {
    const asked = await askQuestion(wiring, fixtures, session, question, options.grade);
    runs.push(asked.run);
    askCalls.push(...asked.askCalls);
    judgeCalls.push(...asked.judgeCalls);
    options.onQuestion?.(asked.run);
  }
  return outputOf(fixtures, session, runs, { ask: askCalls, judge: judgeCalls });
}

/** The run's output from its questions, as the report and results file want it. */
export const outputOf = (
  fixtures: Fixtures,
  session: EvalSession,
  runs: QuestionRun[],
  calls: { ask: CallLog[]; judge: CallLog[] },
): RunOutput => ({
  runs,
  recall: session.evidenceMap === null ? null : recallOf(fixtures, session.evidenceMap),
  quality:
    session.evidenceMap === null || session.checks === null
      ? null
      : qualityOf(fixtures, session.evidenceMap, session.index.current, session.checks),
  evidenceSkipped: session.evidenceMap === null,
  ingest: session.ingest,
  modelCalls: { ingest: session.ingestCalls, ask: calls.ask, judge: calls.judge },
});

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
        : await wiring.judge.matchLabels(
            // Not which ones are traps: the judge must not know.
            labels.map(({ id, kind, description }) => ({ id, kind, description })),
            records,
          );
    for (const match of matches) map.set(match.labelId, match.recordIds);
  }
  return map;
}

/** What the judge says of each record, asked once per ingest. */
async function recordChecks(
  wiring: EvalWiring,
  fixtures: Fixtures,
  index: MeetingIndex,
  ingest: EvalWorkspace['ingest'],
  mayJudge: boolean,
): Promise<RecordCheck[] | null> {
  const key = checksKey(ingest.key, wiring.judge.memoryVersion);
  const saved = ingest.reused ? loadChecks(key) : null;
  if (saved !== null || !mayJudge) return saved;

  const checks: RecordCheck[] = [];
  for (const meeting of fixtures.meetings) {
    const records = index.recordsByMeeting.get(meeting.externalId) ?? [];
    if (records.length > 0)
      checks.push(...(await wiring.judge.checkRecords(meeting.turns, records)));
  }
  saveChecks(key, checks);
  return checks;
}

export function qualityOf(
  fixtures: Pick<Fixtures, 'labels'>,
  map: EvidenceMap,
  current: ReadonlySet<string>,
  checks: readonly RecordCheck[],
): MemoryQuality {
  const labels = [...fixtures.labels.values()].flat();
  const recordsOf = (label: string) => map.get(label) ?? [];
  const isCurrent = (id: string) => current.has(id);
  const traps = labels.filter((label) => label.trap);
  const updates = labels.filter((label) => label.replaces !== undefined);
  return {
    traps: {
      total: traps.length,
      remembered: traps.filter(({ id }) => recordsOf(id).length > 0).map(({ id }) => id),
    },
    updates: {
      total: updates.length,
      right: updates
        .filter(
          ({ id, replaces }) =>
            recordsOf(id).some(isCurrent) &&
            replaces !== undefined &&
            !recordsOf(replaces).some(isCurrent),
        )
        .map(({ id }) => id),
    },
    records: {
      total: checks.length,
      wrong: checks.filter((check) => !check.true).map(({ recordId }) => recordId),
      wrongPerson: checks.filter((check) => !check.rightPerson).map(({ recordId }) => recordId),
    },
  };
}

/** Extraction recall: a label is found when some record expresses it. */
const recallOf = (fixtures: Fixtures, map: EvidenceMap): RecallResult[] =>
  [...fixtures.labels].map(([meeting, all]) => {
    const labels = all.filter(({ trap }) => !trap);
    const found = labels.filter(({ id }) => (map.get(id) ?? []).length > 0);
    return { meeting, labels: labels.length, found: found.map(({ id }) => id) };
  });

const evidenceOf = (question: EvalQuestion, map: EvidenceMap, index: MeetingIndex): Evidence[] =>
  question.expected.evidence.map((label) => {
    const recordIds = map.get(label) ?? [];
    return {
      label,
      recordIds,
      episodeIds: [...new Set(recordIds.flatMap((id) => index.recordEpisodes.get(id) ?? []))],
    };
  });

const attendedBy = (person: SeededPerson, meetings: readonly TranscriptInput[]) =>
  new Set(
    meetings
      .filter((meeting) =>
        meeting.attendees.some((attendee) => attendee.name === person.displayName),
      )
      .map((meeting) => meeting.externalId),
  );
