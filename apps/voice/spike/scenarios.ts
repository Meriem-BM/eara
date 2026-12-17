import type { Metric, Metrics } from './metrics.ts';

export type Actor = 'sara' | 'omar';
export const VOICES: Record<Actor, string> = { sara: 'aura-2-thalia-en', omar: 'aura-2-orion-en' };

/** Every line the fake participants say, so clips can be made before the meeting. */
export const LINES = {
  groupA: ['sara', "I think we should move the launch review to Thursday, the deck isn't ready."],
  groupB: ['omar', 'Thursday works. In this era of shipping every week, one more day is fine.'],
  launch: ['sara', 'Eara, when is the Fernway launch now?'],
  billing: ['omar', 'Eara, can you check who owns the billing migration?'],
  timeline: ['sara', 'Eara, walk me through the launch timeline, step by step.'],
  mmhm: ['omar', 'Mm-hm.'],
  changed: ['sara', 'Eara, walk me through what changed about the launch, step by step.'],
  otherCutIn: ['omar', 'Sorry, quick one, the client just emailed us about pricing.'],
  timelineOmar: ['omar', 'Eara, walk me through the launch timeline again, step by step.'],
  askerCutIn: ['omar', 'Actually, wait, who owns the onboarding emails?'],
  thanks: ['sara', 'Thanks, Eara.'],
} as const satisfies Record<string, readonly [Actor, string]>;
export type LineName = keyof typeof LINES;

export interface Stage {
  /** Plays a line and waits until Eara's page has heard it end. */
  say: (line: LineName) => Promise<void>;
  /** Sends a line now (it reaches the meeting about 2 s later) and doesn't wait. */
  play: (line: LineName) => void;
  waitFor: (match: (metric: Metric) => boolean, timeoutMs: number) => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
}

const started = (m: Metric) => m.kind === 'page.playback' && m.event === 'started';
const ended = (m: Metric) =>
  m.kind === 'page.playback' && (m.event === 'ended' || m.event === 'stopped');
const interrupted = (m: Metric) => m.kind === 'page.interrupted';
const answerDone = (m: Metric) => m.kind === 'answer.done' || m.kind === 'answer.error';

export const SCENARIOS: Array<{ name: string; run: (stage: Stage) => Promise<void> }> = [
  {
    name: 'group-talk',
    run: async ({ say, sleep }) => {
      await say('groupA');
      await sleep(1500);
      await say('groupB');
      await sleep(4000);
    },
  },
  {
    name: 'answer-from-meeting',
    run: async ({ say, waitFor }) => {
      await say('launch');
      await waitFor(answerDone, 15000);
      await waitFor(ended, 15000);
    },
  },
  {
    name: 'needs-search',
    run: async ({ say, waitFor }) => {
      await say('billing');
      await waitFor(answerDone, 20000);
      await waitFor(ended, 15000);
    },
  },
  {
    name: 'backchannel',
    run: async ({ say, play, waitFor }) => {
      await say('timeline');
      await waitFor(started, 15000);
      play('mmhm');
      await waitFor(ended, 25000);
    },
  },
  {
    name: 'other-cuts-in',
    run: async ({ say, play, waitFor, sleep }) => {
      await say('changed');
      await waitFor(started, 15000);
      play('otherCutIn');
      await waitFor(interrupted, 10000);
      await sleep(6000);
    },
  },
  {
    name: 'asker-cuts-in',
    run: async ({ say, play, waitFor }) => {
      await say('timelineOmar');
      await waitFor(started, 15000);
      play('askerCutIn');
      await waitFor(interrupted, 10000);
      await waitFor(started, 15000);
      await waitFor(ended, 15000);
    },
  },
  {
    name: 'dismissal',
    run: async ({ say, sleep }) => {
      await say('thanks');
      await sleep(4000);
    },
  },
];

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted.length === 0 ? null : (sorted[Math.floor(sorted.length / 2)] ?? null);
};
const num = (value: unknown) => (typeof value === 'number' ? value : Number.NaN);

/** Each target with what was measured, pass or fail. */
export function score(metrics: Metrics) {
  const of = (scenario: string, kind: string) =>
    metrics.all.filter((m) => m.scenario === scenario && m.kind === kind);
  const firstGap = (scenario: string, label: string) =>
    of(scenario, 'page.playback').find((m) => m.event === 'started' && m.label === label)?.gapMs;
  const rows: Array<[string, string, string, boolean | null]> = [];
  const row = (what: string, target: string, value: unknown, pass: boolean | null) =>
    rows.push([
      what,
      target,
      value === undefined ? 'not seen' : String(value),
      value === undefined ? false : pass,
    ]);

  const meetingGap = firstGap('answer-from-meeting', 'answer');
  row(
    'Question end → first word (from the meeting)',
    '≤ 1200 ms',
    meetingGap,
    num(meetingGap) <= 1200,
  );
  // The search starts when Eara hears its name, so it is usually done when the question
  // ends; "let me check" is only said when it isn't.
  const fillerGap = firstGap('needs-search', 'filler');
  const searchGap = firstGap('needs-search', 'answer');
  const firstSound = fillerGap ?? searchGap;
  row(
    'Question end → first sound (needed a search)',
    '≤ 1200 ms',
    firstSound,
    num(firstSound) <= 1200,
  );
  row('Question end → answer after a search', '≤ 2500 ms', searchGap, num(searchGap) <= 2500);
  const duck =
    of('backchannel', 'page.duck')[0]?.afterMs ?? of('other-cuts-in', 'page.duck')[0]?.afterMs;
  row('Talked over → Eara ducks', '≤ 150 ms', duck, num(duck) <= 150);
  const afterStart = (scenario: string, kind: string) => {
    const events = metrics.all.filter((m) => m.scenario === scenario);
    const from = events.findIndex(started);
    return from < 0 ? [] : events.slice(from).filter((m) => m.kind === kind);
  };
  const mmStopped =
    afterStart('backchannel', 'page.interrupted').length +
    afterStart('backchannel', 'floor.close').length;
  row(
    '"Mm-hm" while Eara talks',
    'keeps talking',
    mmStopped === 0 ? 'kept talking' : 'stopped or gave up the floor',
    mmStopped === 0,
  );
  const otherStopped = afterStart('other-cuts-in', 'page.interrupted').length > 0;
  const otherClosed = afterStart('other-cuts-in', 'floor.close').length > 0;
  const otherAnswered = afterStart('other-cuts-in', 'answer.start').length > 0;
  row(
    'Someone else cuts in',
    'stops, steps back',
    `${otherStopped ? 'stopped' : 'kept talking'}, ${otherClosed ? 'stepped back' : 'kept the floor'}${otherAnswered ? ', answered them' : ''}`,
    otherStopped && otherClosed && !otherAnswered,
  );
  const askerStopped = afterStart('asker-cuts-in', 'page.interrupted').length > 0;
  const askerAnswered = afterStart('asker-cuts-in', 'page.playback').filter(started).length >= 2;
  row(
    'The asker cuts in',
    'stops, answers the new question',
    `${askerStopped ? 'stopped' : 'kept talking'}, ${askerAnswered ? 'answered' : 'did not answer'}`,
    askerStopped && askerAnswered,
  );
  const falseOpens = of('group-talk', 'floor.open').length + of('dismissal', 'answer.start').length;
  row('Answers when not asked', 'never', falseOpens, falseOpens === 0);

  const names = metrics.all.filter((m) => m.kind === 'name.heard');
  const firstName = (source: string) =>
    median(names.filter((m) => m.source === source).map((m) => num(m.afterMs)));
  const rtt = median(metrics.all.filter((m) => m.kind === 'page.rtt').map((m) => num(m.ms))) ?? 0;
  const less = (value: unknown) => (typeof value === 'number' ? value - rtt : 'not seen');
  const echo = median(metrics.all.filter((m) => m.kind === 'page.selfEcho').map((m) => num(m.rms)));
  const facts = {
    'name heard by Flux (median ms after speech starts)': firstName('flux'),
    'name heard by Recall partial (median ms)': firstName('recall.partial'),
    'name heard by Recall final (median ms)': firstName('recall.final'),
    'names heard as': [...new Set(names.map((m) => m.heardAs))].join(', '),
    'Flux end of turn after voice stops (median ms)': median(
      metrics.all.filter((m) => m.kind === 'flux.endOfTurn').map((m) => num(m.afterVoiceOffMs)),
    ),
    'Recall speaker event lag (median ms)': median(
      metrics.all.filter((m) => m.kind === 'recall.speech').map((m) => num(m.lagMs)),
    ),
    'first word, minus the tunnel round trip (production estimate, ms)': less(meetingGap),
    'first sound after a search, minus the round trip (ms)': less(firstSound),
    'page ↔ this machine round trip (median ms; ~1-2 ms in production)': median(
      metrics.all.filter((m) => m.kind === 'page.rtt').map((m) => num(m.ms)),
    ),
    "Eara's own voice in the meeting audio (rms; ~0 = absent)": echo,
    'model first token (median ms)': median(
      metrics.all.filter((m) => m.kind === 'answer.firstToken').map((m) => num(m.afterMs)),
    ),
    'Recall clip sent → heard by Eara (median ms; test rig only)': median(
      metrics.all.filter((m) => m.kind === 'clip.heard').map((m) => num(m.afterMs)),
    ),
    'answers held until the room was quiet': metrics.all.filter((m) => m.kind === 'page.held')
      .length,
    'Recall events the parser rejected': metrics.all.filter((m) => m.kind === 'recall.unparsed')
      .length,
    'answer errors':
      metrics.all
        .filter((m) => m.kind === 'answer.error')
        .map((m) => m.message)
        .join(' | ') || 'none',
  };
  return { rows, facts };
}
