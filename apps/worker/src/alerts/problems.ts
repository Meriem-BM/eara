import type { FailedJobs, Health } from '@eara/core';
import { HOUR_MS, MINUTE_MS } from '../common/utils/time.ts';
import type { Problem, ProblemKind } from './types/alerts.ts';

// What counts as trouble, and how it is said. Counts, kinds and codes only: an alert
// leaves Eara, so it never says whose job or message it is.

const JOB_WAITS_MS = 15 * MINUTE_MS;
const MESSAGE_WAITS_MS = 24 * HOUR_MS;
const MANY_FAILURES = 5;
/** Fewer than this says little about the rest. */
const FEW_ANSWERS = 3;
const TOO_MANY_FAIL = 0.2;
const TOO_MANY_SLOW = 0.5;

/** What is said when a problem ends. Null where only the day ended. */
export const OVER: Record<ProblemKind, string | null> = {
  jobs: 'Over: jobs are no longer piling up.',
  messages: 'Over: messages are becoming memory again.',
  models: 'Over: the model is answering again.',
  cost: null,
  failing: 'Over: answers are no longer failing.',
  slow: 'Over: answers are quick again.',
  unhelpful: null,
};

interface Now {
  now: Date;
  recentFailures: number;
  dailyCostUsd: number;
}

export const problemsIn = (health: Health, current: Now): Problem[] => [
  ...waitingProblems(health, current.now),
  ...modelProblems(health, current),
  ...answerProblems(health),
];

function waitingProblems({ oldestJob, oldestMessage }: Health, now: Date): Problem[] {
  const problems: Problem[] = [];
  const jobWaited = waited(oldestJob, now);
  if (jobWaited > JOB_WAITS_MS) {
    const minutes = Math.floor(jobWaited / MINUTE_MS);
    const text = `Jobs are piling up: the oldest has waited ${minutes} minutes.`;
    problems.push({ kind: 'jobs', text });
  }
  const messageWaited = waited(oldestMessage, now);
  if (messageWaited > MESSAGE_WAITS_MS) {
    const hours = Math.floor(messageWaited / HOUR_MS);
    const text = `Messages aren't becoming memory: the oldest has waited ${hours} hours.`;
    problems.push({ kind: 'messages', text });
  }
  return problems;
}

function modelProblems(
  { costToday, unpricedToday }: Health,
  { recentFailures, dailyCostUsd }: Now,
): Problem[] {
  const problems: Problem[] = [];
  if (recentFailures >= MANY_FAILURES) {
    const text = `The model keeps failing: ${recentFailures} failed calls in the last 15 minutes.`;
    problems.push({ kind: 'models', text });
  }
  if (costToday >= dailyCostUsd) {
    const cost = `Models have cost $${costToday.toFixed(2)} today; the alert is set at $${dailyCostUsd}.`;
    const missing = ` Not counted: ${unpricedToday} calls to a model without a known price.`;
    problems.push({ kind: 'cost', text: unpricedToday === 0 ? cost : cost + missing });
  }
  return problems;
}

function answerProblems({ answers, failedAnswers, slowAnswers, unhelpful }: Health): Problem[] {
  const problems: Problem[] = [];
  if (failedAnswers >= FEW_ANSWERS && failedAnswers / answers >= TOO_MANY_FAIL) {
    const text = `Answers are failing: ${failedAnswers} of ${answers} in the last hour.`;
    problems.push({ kind: 'failing', text });
  }
  if (slowAnswers >= FEW_ANSWERS && slowAnswers / answers >= TOO_MANY_SLOW) {
    const text = `Answers are slow: ${slowAnswers} of ${answers} took over 30 seconds in the last hour.`;
    problems.push({ kind: 'slow', text });
  }
  if (unhelpful >= FEW_ANSWERS) {
    problems.push({ kind: 'unhelpful', text: `${unhelpful} replies got a 👎 in the last day.` });
  }
  return problems;
}

export function failedJobsText(failed: readonly FailedJobs[]): string | null {
  const total = failed.reduce((sum, { count }) => sum + count, 0);
  if (total === 0) return null;
  const each = failed.map(({ kind, error, count }) => `${kind} (${error}) ×${count}`).join(', ');
  return `${total} ${total === 1 ? 'job' : 'jobs'} failed for good: ${each}.`;
}

const waited = (since: Date | null, now: Date): number =>
  since === null ? 0 : now.getTime() - since.getTime();
