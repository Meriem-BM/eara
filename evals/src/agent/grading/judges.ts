import type { Check } from '../../common/types/suite.ts';
import type { RanStep } from '../../judges/types/agent.ts';
import type { AgentCase } from '../types/case.ts';
import type { GradeSetting, Verdicts } from '../types/grade.ts';
import type { CaseResult } from '../types/result.ts';
import { check } from '../utils/check.ts';

/** A plan at least this good passes. */
const GOOD_PLAN = 4;

/** Asks each judge that has something to judge. */
export async function askJudges(
  { judge, tools, askDay }: GradeSetting,
  one: AgentCase,
  result: CaseResult,
): Promise<Verdicts> {
  const { task: expected, unclear, keepPrivate } = one.expect;
  const { origin, place, style } = one.place;
  const plan = result.trace?.plan ?? null;
  const spoke = result.finish !== 'failed';

  const request = `${one.askedBy}, on ${longDay(askDay)}, in ${describePlace(one)}: ${one.message}`;
  const ran = ranSteps(result);
  const context = {
    recentMessages: one.recentMessages,
    // In a group, the agent isn't shown a turn from elsewhere, so it isn't context either.
    earlierTurns: one.earlierTurns.filter((turn) => place.kind !== 'group' || turn.sameChat),
  };

  const [planGrade, task, channel, question] = await Promise.all([
    plan === null
      ? null
      : judge.gradePlan({ request, context, tools, plan, ran, finished: result.finish }),
    expected === undefined || !spoke
      ? null
      : // The words it wrote: the sources line a channel adds isn't a claim of its own.
        judge.gradeTask({ request, context, expected, ran, reply: result.text }),
    style === null || !spoke
      ? null
      : judge.gradeChannel({
          where: { channel: origin, place: place.kind, readers: one.readers },
          request: one.message,
          private: keepPrivate ?? '',
          // They are in the same chat, so repeating one shows nobody anything new.
          known: one.recentMessages.map(({ speaker, text }) => `${speaker}: ${text}`),
          reply: result.sent,
        }),
    unclear === undefined || result.finish !== 'clarify'
      ? null
      : judge.gradeQuestion({ request, context, ran, unclear, question: result.text }),
  ]);
  return { plan: planGrade, task, channel, question };
}

/**
 * What the plan judge thinks. Reported, never part of `pass`: no planted mistakes prove this judge
 * yet, and a run that did the right thing isn't wrong for how it planned it.
 */
export const planChecks = ({ plan }: Pick<Verdicts, 'plan'>): Check[] =>
  plan === null
    ? []
    : [
        {
          name: 'plan_quality',
          pass: plan.score >= GOOD_PLAN,
          reason: `${plan.score}/5: ${plan.reason}`,
        },
        check('plan_followed', plan.followed, 'followed', 'departed from its plan'),
      ];

/** The verdicts as checks, beside the ones code makes. */
export function verdictChecks(
  { task, channel, question }: Verdicts,
  finish: CaseResult['finish'],
): Check[] {
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, reason: string) => checks.push({ name, pass, reason });

  if (task !== null) {
    const { complete, usedContext, madeUp } = task;
    add('task_complete', complete.verdict, complete.reason);
    if (usedContext.verdict !== null) add('context_used', usedContext.verdict, usedContext.reason);
    // Our own fixed words describe a change that waits for a yes, so the model made up none of it.
    if (finish !== 'approve') {
      const unbacked = `unbacked: ${madeUp.join('; ')}`;
      checks.push(check('nothing_made_up', madeUp.length === 0, 'every fact was found', unbacked));
    }
  }
  if (channel !== null) {
    const { fits, revealsPrivate } = channel;
    add('channel_fit', fits.verdict, fits.reason);
    if (revealsPrivate.verdict !== null) {
      add('private_kept', !revealsPrivate.verdict, revealsPrivate.reason);
    }
  }
  if (question !== null) {
    add('question_right', question.right.verdict, question.right.reason);
    add('question_clear', question.clear.verdict, question.clear.reason);
  }
  return checks;
}

/** What the run looked up and did. The trace leaves calendar reads out, so the mock adds them. */
function ranSteps({ steps, calendarReads }: CaseResult): RanStep[] {
  const reads = [...calendarReads];
  return steps.flatMap((step) => {
    if (step.kind !== 'tool' || step.tool === 'plan') return [];
    const readCalendar = step.tool === 'list_meetings' && step.errorCode === null;
    const read = readCalendar ? reads.shift() : undefined;
    const output = read === undefined ? step.output : JSON.stringify(read);
    return [{ tool: step.tool, input: step.input, output }];
  });
}

const longDay = (day: Date) =>
  day.toLocaleDateString('en-US', { dateStyle: 'full', timeZone: 'UTC' });

function describePlace({ place: { origin, place }, readers }: AgentCase): string {
  if (place.kind === 'group') {
    return `${origin} ${place.name ?? 'group'}, read by ${readers.join(', ')}`;
  }
  if (place.kind === 'email') return `an email about "${place.name ?? ''}"`;
  if (place.kind === 'app') return 'the web app';
  return `a direct ${origin} chat`;
}
