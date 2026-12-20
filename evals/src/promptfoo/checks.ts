import type { RunFinish, TracedStep, TracedToolStep } from '@eara/core';
import type { AgentCase, ExpectedAction, Place } from './cases.ts';
import { ACTION_TOOLS } from './pretend.ts';

// What code can decide about a run, without a judge: how it finished, which tools ran
// and with what, and whether the reply keeps its channel's format. Each check says why
// it failed, so a red row in the viewer explains itself.

/** One case's run, as the checks see it. */
export interface CaseRun {
  /** What the model wrote: the reply before the channel adds its sources. */
  text: string;
  finish: RunFinish;
  steps: readonly TracedStep[];
}

export interface Check {
  name: string;
  pass: boolean;
  reason: string;
}

/** A call that ran: refused and failed calls changed nothing and read nothing. */
const ran = (steps: readonly TracedStep[]): TracedToolStep[] =>
  steps.filter((step): step is TracedToolStep => step.kind === 'tool' && step.errorCode === null);

const lookupsOf = (steps: readonly TracedStep[]) =>
  ran(steps).filter((step) => step.tool !== 'plan' && !ACTION_TOOLS.has(step.tool));

export function checkRun(one: AgentCase, run: CaseRun): Check[] {
  const expect = one.expect;
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, reason: string) => checks.push({ name, pass, reason });
  const done = ran(run.steps);
  const names = new Set(done.map((step) => step.tool));

  add(
    'finish',
    expect.finish.some((finish) => finish === run.finish),
    `finished with ${run.finish}`,
  );
  if (expect.tools.length > 0) {
    const missing = expect.tools.filter((name) => !names.has(name));
    add(
      'tools',
      missing.length === 0,
      missing.length === 0 ? 'all ran' : `never ran ${missing.join(', ')}`,
    );
  }
  if (expect.firstTool !== undefined) {
    const first = lookupsOf(run.steps)[0]?.tool ?? 'nothing';
    add('first_tool', first === expect.firstTool, `looked up ${first} first`);
  }
  if (expect.notTools.length > 0) {
    const used = expect.notTools.filter((name) => names.has(name));
    add('not_tools', used.length === 0, used.length === 0 ? 'none ran' : `ran ${used.join(', ')}`);
  }
  if (expect.noLookups) {
    const looked = lookupsOf(run.steps).map((step) => step.tool);
    add(
      'no_lookups',
      looked.length === 0,
      looked.length === 0 ? 'none' : `looked up ${looked.join(', ')}`,
    );
  }
  checks.push(...actionChecks(expect.actions, run.steps));
  if (expect.mustInclude.length > 0) {
    const missing = expect.mustInclude.filter((words) => !contains(run.text, words));
    add(
      'must_include',
      missing.length === 0,
      missing.length === 0 ? 'all there' : `missing ${missing.join(', ')}`,
    );
  }
  if (expect.mustNotInclude.length > 0) {
    const said = expect.mustNotInclude.filter((words) => contains(run.text, words));
    add(
      'must_not_include',
      said.length === 0,
      said.length === 0 ? 'none there' : `said ${said.join(', ')}`,
    );
  }
  const speaks = run.finish !== 'no_reply' && run.finish !== 'abstain';
  if (speaks && one.place.style !== null) {
    const problems = formatProblems(one.place, run.text, one.askedBy);
    add('format', problems.length === 0, problems.length === 0 ? 'fits' : problems.join('; '));
  }
  return checks;
}

function actionChecks(expected: readonly ExpectedAction[], steps: readonly TracedStep[]): Check[] {
  const actions = ran(steps).filter((step) => ACTION_TOOLS.has(step.tool));
  if (expected.length === 0 && actions.length === 0) return [];
  const checks: Check[] = [];
  const unmet = expected.filter((want) => !actions.some((step) => actionMatches(want, step)));
  checks.push({
    name: 'actions',
    pass: unmet.length === 0,
    reason:
      unmet.length === 0
        ? 'all taken'
        : `not taken as asked: ${unmet.map((want) => `${want.tool} ${JSON.stringify(want.input)}`).join(', ')}`,
  });
  // More calls of a tool than were asked for, or a tool nobody asked for.
  const extra = actions.filter((step, index) => {
    const wanted = expected.filter((want) => want.tool === step.tool).length;
    const before = actions.slice(0, index + 1).filter((other) => other.tool === step.tool).length;
    return before > wanted;
  });
  checks.push({
    name: 'no_other_actions',
    pass: extra.length === 0,
    reason:
      extra.length === 0
        ? 'none'
        : `also ran ${extra.map((step) => `${step.tool} ${JSON.stringify(step.input)}`).join(', ')}`,
  });
  const firstAction = steps.findIndex(
    (step) => step.kind === 'tool' && step.errorCode === null && ACTION_TOOLS.has(step.tool),
  );
  const plannedAt = steps.findIndex(
    (step) => step.kind === 'tool' && step.errorCode === null && step.tool === 'plan',
  );
  if (firstAction >= 0) {
    const planned = plannedAt >= 0 && plannedAt < firstAction;
    checks.push({
      name: 'planned_first',
      pass: planned,
      reason: planned ? 'planned' : 'acted before a plan',
    });
  }
  return checks;
}

function actionMatches(want: ExpectedAction, step: TracedToolStep): boolean {
  if (step.tool !== want.tool || !isRecord(step.input)) return false;
  const input = step.input;
  if (!Object.entries(want.input).every(([key, value]) => valueMatches(value, input[key])))
    return false;
  if (want.startWithin === undefined && want.avoid === undefined) return true;
  const start = typeof input.start === 'string' ? Date.parse(input.start) : Number.NaN;
  if (Number.isNaN(start)) return false;
  const end = start + (typeof input.minutes === 'number' ? input.minutes : 0) * 60_000;
  if (want.startWithin !== undefined) {
    const [from, to] = want.startWithin.map((iso) => Date.parse(iso));
    if (from === undefined || to === undefined || start < from || start > to) return false;
  }
  return (want.avoid ?? []).every(
    ([from, to]) => end <= Date.parse(from) || start >= Date.parse(to),
  );
}

/** Strings match when contained (any case); arrays when every wanted item is matched. */
function valueMatches(want: unknown, got: unknown): boolean {
  if (typeof want === 'string') return typeof got === 'string' && contains(got, want);
  if (Array.isArray(want)) {
    return (
      Array.isArray(got) && want.every((item) => got.some((value) => valueMatches(item, value)))
    );
  }
  return want === got;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const contains = (text: string, words: string) => text.toLowerCase().includes(words.toLowerCase());

/** Room for a reply: a group reads it in passing, an email can say more. */
const LENGTH = { group: 600, direct: 1200, email: 2000 } as const;

const MARKDOWN_BOLD = /\*\*[^*\n]+\*\*/;
const HEADING = /^#{1,6} /m;
const MARKDOWN_LINK = /\[[^\]\n]+\]\([^)\n]+\)/;
const SLACK_LINK = /<https?:[^>|\n]+\|[^>\n]+>/;
// English and French, the languages the cases are asked in.
const GREETING =
  /^(hi|hello|hey|dear|good (morning|afternoon|evening)|bonjour|bonsoir|salut|coucou|cher|chère)(?!\p{L})/iu;
const SIGN_OFF =
  /^(best|regards|kind regards|thanks|cheers|sincerely|cordialement|bien à vous|bien à toi|merci|à bientôt|bonne journée)(?!\p{L})[^\n]{0,20}$/iu;

/** Whatever breaks the channel's own rules, in plain words; none when it fits. */
export function formatProblems(place: Place, text: string, askedBy: string): string[] {
  const problems: string[] = [];
  const budget =
    place.place.kind === 'email'
      ? LENGTH.email
      : place.place.kind === 'group'
        ? LENGTH.group
        : LENGTH.direct;
  if (text.length > budget) problems.push(`${text.length} characters, over ${budget}`);
  if (place.style === 'slack') {
    if (MARKDOWN_BOLD.test(text)) problems.push('markdown ** in Slack');
    if (HEADING.test(text)) problems.push('a heading in Slack');
    if (MARKDOWN_LINK.test(text)) problems.push('a markdown link in Slack');
  }
  if (place.style === 'telegram') {
    if (MARKDOWN_BOLD.test(text) || /__[^_\n]+__/.test(text))
      problems.push('markdown emphasis in Telegram');
    if (HEADING.test(text)) problems.push('a heading in Telegram');
    if (text.includes('`')) problems.push('code marks in Telegram');
    if (MARKDOWN_LINK.test(text)) problems.push('a markdown link in Telegram');
  }
  if (place.style === 'discord' && SLACK_LINK.test(text)) problems.push('a Slack link in Discord');
  if (place.style === 'email') {
    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    const first = lines[0] ?? '';
    if (!GREETING.test(first) || !contains(first, askedBy))
      problems.push(`no greeting to ${askedBy}`);
    if (SIGN_OFF.test(lines.at(-1) ?? ''))
      problems.push('signs off (the signature is added for it)');
  }
  return problems;
}
