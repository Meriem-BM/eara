import type {
  AgenticJudge,
  ChannelGrade,
  PlanGrade,
  QuestionGrade,
  RanStep,
  TaskGrade,
} from '../../judge/agentic.ts';
import type { Check } from '../../promptfoo/harness.ts';
import type { AgentCase } from '../cases/expand.ts';
import type { CaseResult } from '../run/result.ts';
import { check } from './check.ts';

/** What the judges said. Null where one had nothing to judge. */
export interface Verdicts {
  plan: PlanGrade | null;
  task: TaskGrade | null;
  channel: ChannelGrade | null;
  question: QuestionGrade | null;
}

/** What the judges need to know beyond the case itself. */
export interface GradeSetting {
  judge: AgenticJudge;
  tools: ReadonlyArray<{ name: string; description: string }>;
  /** The day every case is asked. */
  askDay: Date;
}

/** A plan at least this good passes. */
const GOOD_PLAN = 4;

/**
 * Asks each judge that has something to judge: the plan when one was made, the task when the
 * case says what doing it means, the place when a reply went to one, and the question when the
 * case expected one.
 */
export async function askJudges(
  { judge, tools, askDay }: GradeSetting,
  one: AgentCase,
  result: CaseResult,
): Promise<Verdicts> {
  const { task: expected, unclear, keepPrivate } = one.expect;
  const { origin, place, style } = one.place;
  const plan = result.trace?.plan ?? null;
  const spoke = result.finish !== 'no_reply' && result.finish !== 'failed';

  const request = `${one.askedBy}, on ${longDay(askDay)}, in ${describePlace(one)}: ${one.message}`;
  const ran = ranSteps(result);
  const context = {
    recentMessages: one.recentMessages,
    // In a group, the agent isn't shown a turn from elsewhere, so it isn't context either.
    earlierTurns: one.earlierTurns.filter((turn) => place.kind !== 'group' || turn.sameChat),
  };

  const [planGrade, task, channel, question] = await Promise.all([
    plan === null ? null : judge.gradePlan({ request, tools, plan, ran, finished: result.finish }),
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
          reply: result.sent,
        }),
    unclear === undefined || result.finish !== 'clarify'
      ? null
      : judge.gradeQuestion({ request, context, ran, unclear, question: result.text }),
  ]);
  return { plan: planGrade, task, channel, question };
}

/** The verdicts as checks, beside the ones code makes. */
export function verdictChecks({ plan, task, channel, question }: Verdicts): Check[] {
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, reason: string) => checks.push({ name, pass, reason });

  if (plan !== null) {
    add('plan_quality', plan.score >= GOOD_PLAN, `${plan.score}/5: ${plan.reason}`);
    checks.push(check('plan_followed', plan.followed, 'followed', 'departed from its plan'));
  }
  if (task !== null) {
    const { complete, usedContext, madeUp } = task;
    add('task_complete', complete.verdict, complete.reason);
    if (usedContext.verdict !== null) add('context_used', usedContext.verdict, usedContext.reason);
    const unbacked = `unbacked: ${madeUp.join('; ')}`;
    checks.push(check('nothing_made_up', madeUp.length === 0, 'every fact was found', unbacked));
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
