import type { CallLog } from '@eara/prompts';

/** The run has cost what it may. What it did so far is kept. */
export class SpendingLimitReached extends Error {}

/** What a run may cost. It stops before the next question or conversation, so it can go slightly over. */
export interface Budget {
  readonly limitUsd: number;
  add(call: CallLog): void;
  /** Every model call of the run. */
  calls(): readonly CallLog[];
  spentUsd(): number;
  /** Throws once the limit is reached, or when a call's cost can't be known. */
  check(): void;
}

export function createBudget(limitUsd: number): Budget {
  const calls: CallLog[] = [];
  const spentUsd = () => calls.reduce((sum, { costUsd = 0 }) => sum + costUsd, 0);
  return {
    limitUsd,
    add: (call) => void calls.push(call),
    calls: () => calls,
    spentUsd,
    check: () => {
      const unpriced = calls.find(({ costUsd }) => costUsd === undefined);
      if (unpriced !== undefined) {
        throw new Error(`${unpriced.model} has no price, so the spending limit can't work`);
      }
      const spent = spentUsd();
      if (spent < limitUsd) return;
      throw new SpendingLimitReached(
        `Stopped: this run cost $${spent.toFixed(2)}, and its limit is $${limitUsd.toFixed(2)} (EVALS_MAX_COST_USD)`,
      );
    },
  };
}

/** What reading cost in past runs, all model calls included. A new kind of text can cost twice that. */
const USD_PER_MILLION_READ = 9;
const CHARS_PER_TOKEN = 4;
/** Answering a question and grading it. */
const USD_PER_QUESTION = 0.01;

/** Roughly what a run will cost, from how much it reads and asks. */
export const estimateUsd = ({ chars, questions }: { chars: number; questions: number }): number =>
  (chars / CHARS_PER_TOKEN / 1_000_000) * USD_PER_MILLION_READ + questions * USD_PER_QUESTION;

export function printEstimate(usd: number, { limitUsd }: Budget): void {
  const doubled = (usd * 2).toFixed(2);
  console.log(
    `about $${usd.toFixed(2)}, maybe up to $${doubled}. It stops at $${limitUsd.toFixed(2)} (EVALS_MAX_COST_USD)`,
  );
}
