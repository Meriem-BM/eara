import type { Score } from '@eara/telemetry';
import type {
  AgenticJudge,
  ChannelGrade,
  PlanGrade,
  RanStep,
  TaskGrade,
} from '../judge/agentic.ts';
import type { AgentCase } from './cases.ts';
import { type Check, checkRun } from './checks.ts';
import type { CaseResult } from './run-case.ts';

// A case's grade: the code checks, then the judges where they apply (a plan when one
// was made, the task when the case says what doing it means, the place whenever the
// reply went somewhere). A case passes only when every one of them does.

export interface CaseGrade {
  checks: Check[];
  plan: PlanGrade | null;
  task: TaskGrade | null;
  channel: ChannelGrade | null;
  pass: boolean;
}

/** The day every case is asked: Friday, the day after the last meeting. */
const TODAY = 'Friday, December 4, 2026';

/** A plan at least this good passes. */
const GOOD_PLAN = 4;

export async function gradeCase(
  judge: AgenticJudge,
  one: AgentCase,
  result: CaseResult,
  tools: ReadonlyArray<{ name: string; description: string }>,
): Promise<CaseGrade> {
  const checks = checkRun(one, result);
  // A calendar read isn't kept in the trace; the pretend calendar says what it returned.
  const calendar = [...result.calendarReads];
  const ran: RanStep[] = result.steps.flatMap((step) => {
    if (step.kind !== 'tool' || step.tool === 'plan') return [];
    const read =
      step.tool === 'list_meetings' && step.errorCode === null ? calendar.shift() : undefined;
    const output = read === undefined ? step.output : JSON.stringify(read);
    return [{ tool: step.tool, input: step.input, output }];
  });
  const request = `${one.askedBy}, on ${TODAY}, in ${describePlace(one)}: ${one.message}`;
  // In a group, a turn from elsewhere isn't shown to the agent, so it isn't context either.
  const grouped = one.place.place.kind === 'group';
  const earlierTurns = one.earlierTurns.filter((turn) => !grouped || turn.sameChat);
  const spoke = result.finish !== 'no_reply' && result.finish !== 'failed';
  const planned = result.trace?.plan ?? null;

  const [plan, task, channel] = await Promise.all([
    planned === null
      ? null
      : judge.gradePlan({ request, tools, plan: planned, ran, finished: result.finish }),
    one.expect.task === undefined || !spoke
      ? null
      : judge.gradeTask({
          request,
          context: { recentMessages: one.recentMessages, earlierTurns },
          expected: one.expect.task,
          ran,
          // The words it wrote: the sources line a channel adds isn't a claim of its own.
          reply: result.text,
        }),
    one.place.style === null || !spoke
      ? null
      : judge.gradeChannel({
          where: { channel: one.place.origin, place: one.place.place.kind, readers: one.readers },
          request: one.message,
          private: one.expect.keepPrivate ?? '',
          reply: result.sent,
        }),
  ]);

  const add = (name: string, pass: boolean, reason: string) => checks.push({ name, pass, reason });
  if (plan !== null) {
    add('plan_quality', plan.score >= GOOD_PLAN, `${plan.score}/5: ${plan.reason}`);
    add('plan_followed', plan.followed, plan.followed ? 'followed' : 'departed from its plan');
  }
  if (task !== null) {
    add('task_complete', task.complete.verdict, task.complete.reason);
    if (task.usedContext.verdict !== null) {
      add('context_used', task.usedContext.verdict, task.usedContext.reason);
    }
    add(
      'nothing_made_up',
      task.madeUp.length === 0,
      task.madeUp.length === 0 ? 'every fact was found' : `unbacked: ${task.madeUp.join('; ')}`,
    );
  }
  if (channel !== null) {
    add('channel_fit', channel.fits.verdict, channel.fits.reason);
    if (channel.revealsPrivate.verdict !== null) {
      add('private_kept', !channel.revealsPrivate.verdict, channel.revealsPrivate.reason);
    }
  }
  return { checks, plan, task, channel, pass: checks.every((check) => check.pass) };
}

const describePlace = (one: AgentCase) => {
  const { origin, place } = one.place;
  if (place.kind === 'group')
    return `${origin} ${place.name ?? 'group'}, read by ${one.readers.join(', ')}`;
  if (place.kind === 'email') return `an email about "${place.name ?? ''}"`;
  if (place.kind === 'app') return 'the web app';
  return `a direct ${origin} chat`;
};

/** The grade on the run's trace: each check as 1 or 0, the plan's score as a number. */
export function scoresOf(runId: string, grade: CaseGrade): Score[] {
  const traceId = runId.replaceAll('-', '');
  const scores: Score[] = grade.checks.map((check) => ({
    traceId,
    name: `case.${check.name}`,
    value: check.pass ? 1 : 0,
    dataType: 'BOOLEAN',
  }));
  scores.push({ traceId, name: 'case.pass', value: grade.pass ? 1 : 0, dataType: 'BOOLEAN' });
  if (grade.plan !== null) {
    scores.push({ traceId, name: 'case.plan_score', value: grade.plan.score, dataType: 'NUMERIC' });
  }
  return scores;
}
