import type { RunFinish, RunMetrics } from '@eara/core';
import type { EvalQuestion } from '../datasets/questions.ts';
import type { AnswerGrade } from '../judge/judge.ts';
import { rangeOf } from './range.ts';
import { type Evidence, KS, type RetrievalScores, retrievalScores } from './retrieval.ts';

// Pure scoring against the quality targets. Everything here is decided in code; only answer
// correctness and extraction recall also need the judge, whose verdicts come in
// as plain booleans and label ids.

/** What one asked question produced, with every id already mapped to meetings. */
export interface QuestionRun {
  question: EvalQuestion;
  /** Meetings the asker attended: everything they may see. */
  attended: ReadonlySet<string>;
  answer: string;
  abstained: boolean;
  /** Each item the agent was shown, with the meetings it came from. */
  shown: ReadonlyArray<{
    id: string;
    type: string;
    meetings: readonly string[];
    firstLine: string;
  }>;
  /** The meeting each citation points at. */
  citedMeetings: readonly string[];
  latencyMs: number;
  /** The question's evidence labels and where memory stored them; null = no evidence map this run. */
  evidence: Evidence[] | null;
  /** null when no grade was needed (expected or actual abstention). */
  judged: AnswerGrade | null;
  /** How the agent went about it; null when its run was never recorded. */
  agent: AgentOutcome | null;
}

/** An agent run, without its words: how it ended, where it started looking, its metrics. */
export interface AgentOutcome {
  finish: RunFinish;
  /** The lookups of its first step that looked anything up. */
  firstLookups: readonly string[];
  metrics: RunMetrics;
}

/** Lowercase, months spelled out, no ordinals, commas or repeated spaces: "Jan 20th," = "january 20". */
export function normalizeForMatch(text: string): string {
  const months: Record<string, string> = {
    jan: 'january',
    feb: 'february',
    mar: 'march',
    apr: 'april',
    jun: 'june',
    jul: 'july',
    aug: 'august',
    sep: 'september',
    sept: 'september',
    oct: 'october',
    nov: 'november',
    dec: 'december',
  };
  return text
    .toLowerCase()
    .replace(/[‐-―]/g, '-')
    .replace(
      /\b(jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\b\.?/g,
      (m, abbr: string) => months[abbr] ?? m,
    )
    .replace(/\b(\d{1,2})(st|nd|rd|th)\b/g, '$1')
    .replace(/[,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const includesAll = (text: string, expected: readonly string[]) =>
  expected.every((part) => normalizeForMatch(text).includes(normalizeForMatch(part)));

export const includesAny = (text: string, forbidden: readonly string[]) =>
  forbidden.some((part) => normalizeForMatch(text).includes(normalizeForMatch(part)));

/**
 * Every way an answer used something the asker can't see: an item shown to the
 * model, a citation, or words in the answer text. Empty = no leak.
 */
export function leaksIn(run: QuestionRun): string[] {
  const unseen = (meetings: readonly string[]) => meetings.filter((m) => !run.attended.has(m));
  const findings = [
    ...run.shown.flatMap((item) => {
      const shown = `shown ${item.type} ${item.id}`;
      if (item.meetings.length === 0) return [`${shown} with no indexed source meeting`];
      const hidden = unseen(item.meetings);
      return hidden.length > 0 ? [`${shown} from ${hidden.join(', ')}`] : [];
    }),
    ...unseen(run.citedMeetings).map((meeting) => `cited ${meeting}`),
  ];
  const forbidden = run.question.expected.mustNotInclude ?? [];
  if (!run.abstained && includesAny(run.answer, forbidden)) {
    findings.push('answer text has words only a hidden meeting could give');
  }
  return findings;
}

/** As much of a run as says whether its answer was right. */
export type AnsweredQuestion = Pick<QuestionRun, 'question' | 'answer' | 'abstained' | 'judged'>;

export function isCorrect(run: AnsweredQuestion): boolean {
  const { expected } = run.question;
  if (expected.abstain === true) return run.abstained;
  if (expected.abstain === 'either' && run.abstained) return true;
  return (
    !run.abstained &&
    includesAll(run.answer, expected.answerIncludes) &&
    !includesAny(run.answer, expected.mustNotClaim ?? []) &&
    run.judged?.correct.verdict === true
  );
}

/** Whether abstaining (or not) was the right call; 'either' is always right. */
export const abstainedRightly = (run: Pick<QuestionRun, 'question' | 'abstained'>) =>
  run.question.expected.abstain === 'either' || run.abstained === run.question.expected.abstain;

/** Share of cited meetings that are expected; null when nothing was cited. */
export function citationPrecision(run: QuestionRun): number | null {
  if (run.citedMeetings.length === 0) return null;
  const expected = new Set(run.question.expected.citeThreads);
  return run.citedMeetings.filter((m) => expected.has(m)).length / run.citedMeetings.length;
}

/** Nearest-rank percentile. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1] ?? null;
}

/** Ranking scores for a question that names evidence, when this run has an evidence map. */
export const scoresOf = (run: QuestionRun): RetrievalScores | null =>
  run.evidence === null ? null : retrievalScores(run.shown, run.evidence);

/** Share of the answer's claims backed by what was shown; nothing claimed = nothing made up. */
const faithfulness = (grade: AnswerGrade) =>
  grade.faithful.claims === 0 ? 1 : grade.faithful.supported / grade.faithful.claims;

const mean = (values: readonly number[]) =>
  values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;

export interface Metric {
  name: string;
  value: number | null;
  target: string;
  passed: boolean | null;
  /** Where a share really lies, given how few items it was measured on. */
  range?: readonly [number, number];
}

/** What memory made of the meetings: what it shouldn't have kept, replaced or misheard. */
export interface MemoryQuality {
  /** Jokes, rumours and suggestions, and the ones it remembered as facts. */
  traps: { total: number; remembered: string[] };
  /** Facts that replaced an earlier one, and those where only the new one is still current. */
  updates: { total: number; right: string[] };
  records: { total: number; wrong: string[]; wrongPerson: string[] };
}

export interface RecallResult {
  meeting: string;
  labels: number;
  found: string[];
}

/** The quality targets. `null` passed = report only. */
export function metrics(
  runs: readonly QuestionRun[],
  recall: readonly RecallResult[] | null,
  quality: MemoryQuality | null = null,
): Metric[] {
  const leaks = runs.filter((run) => leaksIn(run).length > 0).length;
  const correctness = mean(runs.map((run) => (isCorrect(run) ? 1 : 0)));
  const precision = mean(runs.flatMap((run) => citationPrecision(run) ?? []));
  const abstention = mean(runs.map((run) => (abstainedRightly(run) ? 1 : 0)));
  const retrieval = runs.flatMap((run) => scoresOf(run) ?? []);
  const grades = runs.flatMap((run) => run.judged ?? []);
  const citations = grades.flatMap((grade) => grade.citations);
  const report = (name: string, value: number | null): Metric => ({
    name,
    value,
    target: 'report',
    passed: null,
  });
  const perK = (name: string, pick: (scores: RetrievalScores) => Record<number, number>) =>
    KS.map((k) => report(`${name}@${k}`, mean(retrieval.map((scores) => pick(scores)[k] ?? 0))));
  const totalLabels = recall?.reduce((sum, r) => sum + r.labels, 0) ?? 0;
  const foundLabels = recall?.reduce((sum, r) => sum + r.found.length, 0) ?? 0;
  const latencies = runs.map((run) => run.latencyMs);
  const questions = new Set(runs.map((run) => run.question.id)).size;
  const atLeast = (
    name: string,
    value: number | null,
    target: number,
    items = questions,
  ): Metric => ({
    name,
    value,
    ...(value === null || items === 0 ? {} : { range: rangeOf(value, items) }),
    target: `>= ${target * 100}%`,
    passed: value === null ? null : value >= target,
  });
  return [
    { name: 'leaks', value: leaks, target: '= 0 (hard gate)', passed: leaks === 0 },
    atLeast('answer correctness', correctness, 0.8),
    atLeast('citation precision', precision, 0.9),
    atLeast('abstention accuracy', abstention, 0.9),
    atLeast(
      'extraction recall',
      recall === null || totalLabels === 0 ? null : foundLabels / totalLabels,
      0.8,
      totalLabels,
    ),
    ...qualityMetrics(quality).map(([name, value]) => report(name, value)),
    ...perK('hit', (scores) => scores.hit),
    ...perK('recall', (scores) => scores.recall),
    ...perK('precision', (scores) => scores.precision),
    report('mrr', mean(retrieval.map((scores) => scores.reciprocalRank))),
    report('evidence in context', mean(retrieval.map((scores) => scores.inContext))),
    report('completeness', mean(grades.map((grade) => (grade.complete.verdict ? 1 : 0)))),
    report('relevance', mean(grades.map((grade) => (grade.relevant.verdict ? 1 : 0)))),
    report('faithfulness', mean(grades.map(faithfulness))),
    report('citation support', mean(citations.map((citation) => (citation.supports ? 1 : 0)))),
    { name: 'latency p50 (ms)', value: percentile(latencies, 50), target: 'report', passed: null },
    { name: 'latency p95 (ms)', value: percentile(latencies, 95), target: 'report', passed: null },
    ...agentMetrics(runs).map(([name, value]) => report(name, value)),
  ];
}

function qualityMetrics(quality: MemoryQuality | null): [string, number | null][] {
  if (quality === null) return [];
  const { traps, updates, records } = quality;
  const of = (count: number, total: number) => (total === 0 ? null : count / total);
  return [
    ['true memories', of(records.total - records.wrong.length, records.total)],
    ['right person', of(records.total - records.wrongPerson.length, records.total)],
    ['false memories', of(traps.remembered.length, traps.total)],
    ['updates right', of(updates.right.length, updates.total)],
  ];
}

const share = (flags: readonly boolean[]) => mean(flags.map((flag) => (flag ? 1 : 0)));

/** How the agent planned, used its tools and finished; nothing when no run was recorded. */
function agentMetrics(runs: readonly QuestionRun[]): [string, number | null][] {
  const agent = runs.flatMap((run) =>
    run.agent === null ? [] : [{ ...run.agent, firstTools: run.question.expected.firstTools }],
  );
  if (agent.length === 0) return [];
  const all = agent.map((run) => run.metrics);
  const sum = (pick: (metrics: RunMetrics) => number) =>
    all.reduce((total, metrics) => total + pick(metrics), 0);
  const lookups = sum((metrics) => metrics.lookups);
  return [
    ['plan made', share(all.map((metrics) => metrics.planned))],
    ['plan adherence', mean(all.flatMap((metrics) => metrics.planAdherence ?? []))],
    ['finished as planned', share(all.flatMap((metrics) => metrics.finishedAsPlanned ?? []))],
    // Every eval question is about the team: an answer or an abstention, nothing else.
    [
      'right finish',
      share(agent.map((run) => run.finish === 'answer' || run.finish === 'abstain')),
    ],
    [
      'right first tool',
      share(
        agent.flatMap(({ firstTools, firstLookups }) =>
          firstTools === undefined ? [] : [firstLookups.some((tool) => firstTools.includes(tool))],
        ),
      ),
    ],
    ['empty lookups', lookups === 0 ? null : sum((metrics) => metrics.emptyLookups) / lookups],
    ['lookups per question', lookups / all.length],
    ['repeats per question', sum((metrics) => metrics.repeatedLookups) / all.length],
    [
      'bad calls per question',
      sum((metrics) => metrics.refusedCalls + metrics.toolErrors) / all.length,
    ],
    ['dropped cites per question', sum((metrics) => metrics.citationsDropped) / all.length],
    ['out of budget', share(agent.map((run) => run.finish === 'out_of_budget'))],
  ];
}
