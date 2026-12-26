import type { Score } from '@eara/telemetry';
import type {
  AgenticJudge,
  ChannelGrade,
  PlanGrade,
  QuestionGrade,
  RanStep,
  TaskGrade,
} from '../judge/agentic.ts';
import type { AgentCase } from './cases.ts';
import { type Check, checkRun } from './checks.ts';
import type { CaseResult } from './run-case.ts';

// A case's grade: the code checks, then the judges where they apply (a plan when one
// was made, the task when the case says what doing it means, the place whenever the
// reply went somewhere, the question when it asked one). A case passes only when every one of them does.

export interface CaseGrade {
  checks: Check[];
  plan: PlanGrade | null;
  task: TaskGrade | null;
  channel: ChannelGrade | null;
  question: QuestionGrade | null;
  pass: boolean;
}

/** A plan at least this good passes. */
const GOOD_PLAN = 4;

/** The checks that say a turn did what was asked, whatever its style. */
const DOES_THE_TASK: ReadonlySet<string> = new Set([
  'finish',
  'tools',
  'actions',
  'no_other_actions',
  'must_include',
  'task_complete',
]);

/** What the judges need to know beyond the case itself. */
export interface GradeSetting {
  judge: AgenticJudge;
  tools: ReadonlyArray<{ name: string; description: string }>;
  /** The day every case is asked. */
  askDay: Date;
}

/** The case's grade: every turn has to pass. Its plan and verdicts are the first turn's. */
export async function gradeCase(
  setting: GradeSetting,
  one: AgentCase,
  result: CaseResult,
): Promise<CaseGrade> {
  const first = await gradeTurn(setting, one, result);
  if (one.followUps.length === 0) return first;

  const turns = [first.checks];
  for (const [index, turn] of one.followUps.entries()) {
    const ran = result.followUps[index];
    if (ran === undefined) continue;
    const earlierTurns = turnsBefore(one, result, index);
    const { checks } = await gradeTurn(setting, { ...turn, earlierTurns }, ran);
    const before = index === 0 ? result : result.followUps[index - 1];
    turns.push(before?.finish === 'clarify' ? [...checks, replyUsed(checks)] : checks);
  }
  const checks = mergeTurns(turns);
  return { ...first, checks, pass: checks.every((check) => check.pass) };
}

/** After its question was answered: did it do what was asked, with that answer? */
function replyUsed(checks: readonly Check[]): Check {
  const missed = checks.find(({ name, pass }) => !pass && DOES_THE_TASK.has(name));
  return { name: 'reply_used', pass: missed === undefined, reason: missed?.reason ?? 'used' };
}

/** What a later turn could see of the ones before it: its own chat, answered as it really was. */
function turnsBefore(one: AgentCase, result: CaseResult, index: number): AgentCase['earlierTurns'] {
  const turn = one.followUps[index];
  if (turn === undefined) return [];
  const grouped = turn.place.place.kind === 'group';
  const asked = [one, ...one.followUps].slice(0, index + 1);
  const answered = [result, ...result.followUps];
  return asked.flatMap((earlier, position) => {
    const sameChat = earlier.place.id === turn.place.id;
    if (earlier.askedBy !== turn.askedBy && !(grouped && sameChat)) return [];
    const minutesAgo = one.followUps
      .slice(position, index + 1)
      .reduce((sum, { minutesLater }) => sum + minutesLater, 0);
    const said = {
      question: earlier.message,
      answer: answered[position]?.text ?? '',
      where: earlier.place.id,
      sameChat,
      minutesAgo,
    };
    return [...earlier.earlierTurns, said];
  });
}

/** One check per name over all turns, saying which turn it failed in. */
function mergeTurns(turns: ReadonlyArray<readonly Check[]>): Check[] {
  const all = turns.flatMap((checks, index) =>
    checks.map((check) => ({ ...check, reason: `turn ${index + 1}: ${check.reason}` })),
  );
  return [...new Set(all.map(({ name }) => name))].map((name) => {
    const same = all.filter((check) => check.name === name);
    const failed = same.filter((check) => !check.pass);
    const told = failed.length === 0 ? same : failed;
    return {
      name,
      pass: failed.length === 0,
      reason: told.map(({ reason }) => reason).join('; '),
    };
  });
}

async function gradeTurn(
  { judge, tools, askDay }: GradeSetting,
  one: AgentCase,
  result: CaseResult,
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
  const request = `${one.askedBy}, on ${longDay(askDay)}, in ${describePlace(one)}: ${one.message}`;
  // In a group, a turn from elsewhere isn't shown to the agent, so it isn't context either.
  const grouped = one.place.place.kind === 'group';
  const earlierTurns = one.earlierTurns.filter((turn) => !grouped || turn.sameChat);
  const spoke = result.finish !== 'no_reply' && result.finish !== 'failed';
  const planned = result.trace?.plan ?? null;

  const context = { recentMessages: one.recentMessages, earlierTurns };
  const { unclear } = one.expect;

  const [plan, task, channel, question] = await Promise.all([
    planned === null
      ? null
      : judge.gradePlan({ request, tools, plan: planned, ran, finished: result.finish }),
    one.expect.task === undefined || !spoke
      ? null
      : judge.gradeTask({
          request,
          context,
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
    unclear === undefined || result.finish !== 'clarify'
      ? null
      : judge.gradeQuestion({ request, context, ran, unclear, question: result.text }),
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
  if (question !== null) {
    add('question_right', question.right.verdict, question.right.reason);
    add('question_clear', question.clear.verdict, question.clear.reason);
  }
  return { checks, plan, task, channel, question, pass: checks.every((check) => check.pass) };
}

const longDay = (day: Date) =>
  day.toLocaleDateString('en-US', { dateStyle: 'full', timeZone: 'UTC' });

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
