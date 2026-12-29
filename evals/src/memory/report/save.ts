import { execFileSync } from 'node:child_process';
import { resultsPrefix, stampNow, writeResults } from '../../common/scoring/results-file.ts';
import { usageByTask, usageOf } from '../../common/scoring/usage.ts';
import type { Metric } from '../../common/types/metrics.ts';
import { isCorrect, leaksIn } from '../scoring/correctness.ts';
import { scoresOf } from '../scoring/retrieval.ts';
import type { RunOutput } from '../types/run.ts';

/** A memory run's results, with every question's scores. */
export function saveResults(
  company: string,
  output: RunOutput,
  table: readonly Metric[],
  versions: Record<string, string>,
): string {
  const usage = Object.fromEntries(
    Object.entries(output.modelCalls).map(([phase, calls]) => [phase, usageOf(calls)]),
  );
  const runs = output.runs.map((run) => ({
    ...run,
    attended: [...run.attended],
    correct: isCorrect(run),
    leaks: leaksIn(run),
    retrieval: scoresOf(run),
  }));
  const byTask = usageByTask(Object.values(output.modelCalls).flat());
  return writeResults(`${resultsPrefix('memory', company)}${stampNow()}-${commitSha()}`, {
    versions,
    metrics: table,
    usage,
    usageByTask: byTask,
    recall: output.recall,
    quality: output.quality,
    runs,
  });
}

function commitSha(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    // Not a git checkout (or no commits yet): the timestamp alone names the run.
    return 'nogit';
  }
}
