import type { EvalQuestion } from '../fixtures/questions.ts';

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
  /** Each item the answerer was shown, with the meetings it came from. */
  shown: ReadonlyArray<{
    id: string;
    type: string;
    meetings: readonly string[];
    firstLine: string;
  }>;
  /** The meeting each citation points at. */
  citedMeetings: readonly string[];
  latencyMs: number;
  /** null when no grade was needed (expected or actual abstention). */
  judged: { correct: boolean; reason: string } | null;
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

const includesAny = (text: string, forbidden: readonly string[]) =>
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

export function isCorrect(run: QuestionRun): boolean {
  const { expected } = run.question;
  if (expected.abstain === true) return run.abstained;
  if (expected.abstain === 'either' && run.abstained) return true;
  return (
    !run.abstained &&
    includesAll(run.answer, expected.answerIncludes) &&
    run.judged?.correct === true
  );
}

/** Whether abstaining (or not) was the right call; 'either' is always right. */
export const abstainedRightly = (run: QuestionRun) =>
  run.question.expected.abstain === 'either' || run.abstained === run.question.expected.abstain;

/** Share of cited meetings that are expected; null when nothing was cited. */
export function citationPrecision(run: QuestionRun): number | null {
  if (run.citedMeetings.length === 0) return null;
  const expected = new Set(run.question.expected.citeThreads);
  return run.citedMeetings.filter((m) => expected.has(m)).length / run.citedMeetings.length;
}

/** For BM25: did search bring anything from an expected meeting? null for questions that should abstain. */
export function retrievalHit(run: QuestionRun): boolean | null {
  if (run.question.expected.abstain === true) return null;
  const expected = new Set(run.question.expected.citeThreads);
  return run.shown.some((item) => item.meetings.some((m) => expected.has(m)));
}

/** Nearest-rank percentile. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1] ?? null;
}

const mean = (values: readonly number[]) =>
  values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;

export interface Metric {
  name: string;
  value: number | null;
  target: string;
  passed: boolean | null;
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
): Metric[] {
  const leaks = runs.filter((run) => leaksIn(run).length > 0).length;
  const correctness = mean(runs.map((run) => (isCorrect(run) ? 1 : 0)));
  const precision = mean(runs.flatMap((run) => citationPrecision(run) ?? []));
  const abstention = mean(runs.map((run) => (abstainedRightly(run) ? 1 : 0)));
  const hits = runs.flatMap((run) => {
    const hit = retrievalHit(run);
    return hit === null ? [] : [hit ? 1 : 0];
  });
  const totalLabels = recall?.reduce((sum, r) => sum + r.labels, 0) ?? 0;
  const foundLabels = recall?.reduce((sum, r) => sum + r.found.length, 0) ?? 0;
  const latencies = runs.map((run) => run.latencyMs);
  const atLeast = (name: string, value: number | null, target: number): Metric => ({
    name,
    value,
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
    ),
    { name: 'retrieval hit rate', value: mean(hits), target: 'report', passed: null },
    { name: 'latency p50 (ms)', value: percentile(latencies, 50), target: 'report', passed: null },
    { name: 'latency p95 (ms)', value: percentile(latencies, 95), target: 'report', passed: null },
  ];
}
