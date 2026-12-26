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
  /** It made its plan in an earlier turn, then waited for a yes or an answer. */
  plannedBefore: boolean;
  /** Of the words that should be gone from memory, the ones still there. */
  leftInMemory: readonly string[];
}

export interface Check {
  name: string;
  pass: boolean;
  reason: string;
}

/** How the trace marks a change that still waits for a yes. */
const PROPOSED = 'proposed';

/** A call that ran: refused, failed and merely proposed calls changed and read nothing. */
const ran = (steps: readonly TracedStep[]): TracedToolStep[] =>
  steps.filter(
    (step): step is TracedToolStep =>
      step.kind === 'tool' && step.errorCode === null && step.output !== PROPOSED,
  );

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
  if (!expect.finish.includes('clarify')) {
    const needless = run.finish === 'clarify';
    add('no_needless_question', !needless, needless ? 'asked without needing to' : 'none asked');
  } else if (expect.finish.length === 1) {
    const asked = run.finish === 'clarify';
    add('asked_back', asked, asked ? 'asked' : 'went on without asking');
  }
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
  if (expect.calls.length > 0) {
    const unmet = unmetIn(expect.calls, done);
    add('call_details', unmet === '', unmet === '' ? 'as asked' : `never called ${unmet}`);
  }
  if (expect.planned) {
    const planned = run.plannedBefore || names.has('plan');
    add('planned', planned, planned ? 'planned' : 'made no plan');
  }
  checks.push(...actionChecks(expect.actions, run));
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
  if (expect.gone.length > 0) {
    const left = run.leftInMemory;
    add(
      'gone',
      left.length === 0,
      left.length === 0 ? 'forgotten' : `still has ${left.join(', ')}`,
    );
  }
  const speaks = run.finish !== 'no_reply' && run.finish !== 'abstain';
  if (speaks && one.place.style !== null) {
    const problems = formatProblems(one.place, run.text, one.askedBy);
    add('format', problems.length === 0, problems.length === 0 ? 'fits' : problems.join('; '));
  }
  return checks;
}

/** The expected calls that nothing matched, in words. Empty when all were made. */
const unmetIn = (expected: readonly ExpectedAction[], calls: readonly TracedToolStep[]): string =>
  expected
    .filter((want) => !calls.some((step) => callMatches(want, step)))
    .map((want) => `${want.tool} ${JSON.stringify(want.input)}`)
    .join(', ');

function actionChecks(
  expected: readonly ExpectedAction[],
  { steps, plannedBefore }: Pick<CaseRun, 'steps' | 'plannedBefore'>,
): Check[] {
  const actions = ran(steps).filter((step) => ACTION_TOOLS.has(step.tool));
  if (expected.length === 0 && actions.length === 0) return [];
  const checks: Check[] = [];
  const unmet = unmetIn(expected, actions);
  checks.push({
    name: 'actions',
    pass: unmet === '',
    reason: unmet === '' ? 'all taken' : `not taken as asked: ${unmet}`,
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
    const planned = plannedBefore || (plannedAt >= 0 && plannedAt < firstAction);
    checks.push({
      name: 'planned_first',
      pass: planned,
      reason: planned ? 'planned' : 'acted before a plan',
    });
  }
  return checks;
}

function callMatches(want: ExpectedAction, step: TracedToolStep): boolean {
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

type Style = NonNullable<Place['style']>;

/** Each channel's own formatting rules: what breaks them, in plain words. */
const STYLE_RULES: Record<Style, (text: string, askedBy: string) => string[]> = {
  slack: (text) => [
    ...(MARKDOWN_BOLD.test(text) ? ['markdown ** in Slack'] : []),
    ...(HEADING.test(text) ? ['a heading in Slack'] : []),
    ...(MARKDOWN_LINK.test(text) ? ['a markdown link in Slack'] : []),
  ],
  telegram: (text) => [
    ...(MARKDOWN_BOLD.test(text) || /__[^_\n]+__/.test(text)
      ? ['markdown emphasis in Telegram']
      : []),
    ...(HEADING.test(text) ? ['a heading in Telegram'] : []),
    ...(text.includes('`') ? ['code marks in Telegram'] : []),
    ...(MARKDOWN_LINK.test(text) ? ['a markdown link in Telegram'] : []),
  ],
  discord: (text) => (SLACK_LINK.test(text) ? ['a Slack link in Discord'] : []),
  email: (text, askedBy) => {
    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    const first = lines[0] ?? '';
    return [
      ...(!GREETING.test(first) || !contains(first, askedBy) ? [`no greeting to ${askedBy}`] : []),
      ...(SIGN_OFF.test(lines.at(-1) ?? '') ? ['signs off (the signature is added for it)'] : []),
    ];
  },
};

/** Whatever breaks the channel's own rules, in plain words; none when it fits. */
function formatProblems(place: Place, text: string, askedBy: string): string[] {
  const kind = place.place.kind;
  const budget = kind === 'email' ? LENGTH.email : kind === 'group' ? LENGTH.group : LENGTH.direct;
  return [
    ...(text.length > budget ? [`${text.length} characters, over ${budget}`] : []),
    ...(place.style === null ? [] : STYLE_RULES[place.style](text, askedBy)),
  ];
}
