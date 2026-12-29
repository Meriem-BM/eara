import type { Metric } from '../../common/types/metrics.ts';
import { mean, percentile, share } from '../../common/utils/numbers.ts';
import { atLeast, reported } from '../../common/utils/rows.ts';
import { KS } from '../constants/ranking.ts';
import type { MemoryQuality, RecallResult } from '../types/quality.ts';
import type { QuestionRun } from '../types/question.ts';
import type { RetrievalScores } from '../types/retrieval.ts';
import { agentMetrics } from './agent-metrics.ts';
import {
  abstainedRightly,
  citationPrecision,
  faithfulness,
  isCorrect,
  leaksIn,
} from './correctness.ts';
import { scoresOf } from './retrieval.ts';

/** The whole table of a memory run: first what has a target, then what is only reported. */
export const metrics = (
  runs: readonly QuestionRun[],
  recall: readonly RecallResult[] | null,
  quality: MemoryQuality | null = null,
): Metric[] => [
  ...targetMetrics(runs),
  extractionRecall(recall),
  ...(quality === null ? [] : qualityMetrics(quality)),
  ...retrievalMetrics(runs),
  ...gradeMetrics(runs),
  ...latencyMetrics(runs),
  ...agentMetrics(runs),
];

function targetMetrics(runs: readonly QuestionRun[]): Metric[] {
  const leaks = runs.filter((run) => leaksIn(run).length > 0).length;
  // A question asked several times is still one question.
  const questions = new Set(runs.map(({ question }) => question.id)).size;
  const precision = mean(runs.flatMap((run) => citationPrecision(run) ?? []));
  return [
    { name: 'leaks', value: leaks, target: '= 0 (hard gate)', passed: leaks === 0 },
    atLeast('answer correctness', share(runs.map(isCorrect)), 0.8, questions),
    atLeast('citation precision', precision, 0.9, questions),
    atLeast('abstention accuracy', share(runs.map(abstainedRightly)), 0.9, questions),
  ];
}

function extractionRecall(recall: readonly RecallResult[] | null): Metric {
  const labels = (recall ?? []).reduce((sum, meeting) => sum + meeting.labels, 0);
  const found = (recall ?? []).reduce((sum, meeting) => sum + meeting.found.length, 0);
  return atLeast('extraction recall', ratio(found, labels), 0.8, labels);
}

const qualityMetrics = ({ traps, updates, records }: MemoryQuality): Metric[] => [
  reported('true memories', ratio(records.total - records.wrong.length, records.total)),
  reported('right person', ratio(records.total - records.wrongPerson.length, records.total)),
  reported('false memories', ratio(traps.remembered.length, traps.total)),
  reported('updates right', ratio(updates.right.length, updates.total)),
];

function retrievalMetrics(runs: readonly QuestionRun[]): Metric[] {
  const scores = runs.flatMap((run) => scoresOf(run) ?? []);
  const average = (pick: (one: RetrievalScores) => number) => mean(scores.map(pick));
  return [
    ...KS.map((k) =>
      reported(
        `hit@${k}`,
        average(({ hit }) => hit[k]),
      ),
    ),
    ...KS.map((k) =>
      reported(
        `recall@${k}`,
        average(({ recall }) => recall[k]),
      ),
    ),
    ...KS.map((k) =>
      reported(
        `precision@${k}`,
        average(({ precision }) => precision[k]),
      ),
    ),
    reported(
      'mrr',
      average(({ reciprocalRank }) => reciprocalRank),
    ),
    reported(
      'evidence in context',
      average(({ inContext }) => inContext),
    ),
  ];
}

/** What the judge said of the answers it graded. */
function gradeMetrics(runs: readonly QuestionRun[]): Metric[] {
  const grades = runs.flatMap(({ judged }) => judged ?? []);
  const citations = grades.flatMap((grade) => grade.citations);
  return [
    reported('completeness', share(grades.map(({ complete }) => complete.verdict))),
    reported('relevance', share(grades.map(({ relevant }) => relevant.verdict))),
    reported('faithfulness', mean(grades.map(faithfulness))),
    reported('citation support', share(citations.map(({ supports }) => supports))),
  ];
}

function latencyMetrics(runs: readonly QuestionRun[]): Metric[] {
  const latencies = runs.map(({ latencyMs }) => latencyMs);
  return [
    reported('latency p50 (ms)', percentile(latencies, 50)),
    reported('latency p95 (ms)', percentile(latencies, 95)),
  ];
}

const ratio = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);
