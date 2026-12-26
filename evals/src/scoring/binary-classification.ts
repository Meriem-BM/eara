/** One labelled example: the right answer to its yes-or-no question, and what a model said. */
export interface BinaryRun {
  id: string;
  expected: boolean;
  said: boolean;
}

export interface BinaryScore {
  /** Of the times it said yes, the share that was right. */
  precision: number;
  /** Of the times yes was right, the share it said so. */
  recall: number;
  accuracy: number;
  /** It said yes and shouldn't have. */
  wrongYes: string[];
  /** It should have said yes and didn't. */
  missedYes: string[];
}

export function scoreBinary(runs: readonly BinaryRun[]): BinaryScore {
  const saidYes = runs.filter((run) => run.said);
  const shouldBeYes = runs.filter((run) => run.expected);
  const wrongYes = saidYes.filter((run) => !run.expected).map((run) => run.id);
  const missedYes = shouldBeYes.filter((run) => !run.said).map((run) => run.id);
  const share = (part: number, whole: number) => (whole === 0 ? 1 : part / whole);
  return {
    precision: share(saidYes.length - wrongYes.length, saidYes.length),
    recall: share(shouldBeYes.length - missedYes.length, shouldBeYes.length),
    accuracy: share(runs.filter((run) => run.said === run.expected).length, runs.length),
    wrongYes,
    missedYes,
  };
}

export interface BinaryTargets {
  precision: number;
  recall: number;
  /** What a wrong yes and a missed yes mean here, in the report's words. */
  wrongYes: string;
  missedYes: string;
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

/** Prints the score. Gives back whether it meets both targets. */
export function reportBinary(title: string, score: BinaryScore, targets: BinaryTargets): boolean {
  console.log(title);
  console.log(
    `  precision ${percent(score.precision)} (target ${percent(targets.precision)}), recall ${percent(score.recall)} (target ${percent(targets.recall)}), accuracy ${percent(score.accuracy)}`,
  );
  if (score.wrongYes.length > 0) console.log(`  ${targets.wrongYes}: ${score.wrongYes.join(', ')}`);
  if (score.missedYes.length > 0) {
    console.log(`  ${targets.missedYes}: ${score.missedYes.join(', ')}`);
  }
  return score.precision >= targets.precision && score.recall >= targets.recall;
}
