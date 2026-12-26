import type { LangfuseClient } from '@langfuse/client';

// Eara's dashboard: what each chart shows. The names of scores and observations are the ones
// the files in langfuse/ send. To see one company, filter the dashboard by its tag, company:<id>.

type Widgets = LangfuseClient['api']['unstable']['dashboardWidgets'];
export type Chart = Parameters<Widgets['create']>[0];
type Filter = Chart['filters'][number];
type Metric = Chart['metrics'][number];

const only = (column: string, ...value: string[]): Filter => ({
  column,
  operator: 'any of',
  type: 'stringOptions',
  value,
});
const by = (...fields: string[]) => fields.map((field) => ({ field }));

const RUNS = only('name', 'agent run');
const SAVES = only('name', 'save memory');
const CALLS = only('type', 'GENERATION');

const COUNT: Metric = { measure: 'count', agg: 'count' };
const COST: Metric = { measure: 'totalCost', agg: 'sum' };
/** Typical, and the slowest 5%. */
const TIMES: Metric[] = [
  { measure: 'latency', agg: 'p50' },
  { measure: 'latency', agg: 'p95' },
];
const SHARE: Metric = { measure: 'value', agg: 'avg' };
const SUM: Metric = { measure: 'value', agg: 'sum' };
const VALUES: Metric[] = [
  { measure: 'value', agg: 'p50' },
  { measure: 'value', agg: 'p95' },
];

const RIGHT: Chart[] = [
  {
    name: 'Right? Share of 👍',
    description: 'Of the replies someone reacted to.',
    view: 'scores-boolean',
    dimensions: [],
    metrics: [SHARE],
    filters: [only('name', 'user_feedback')],
    chartType: 'NUMBER',
  },
  {
    name: 'Right? 👍 and 👎',
    description: 'True is a 👍.',
    view: 'scores-boolean',
    dimensions: by('booleanValue'),
    metrics: [COUNT],
    filters: [only('name', 'user_feedback')],
    chartType: 'BAR_TIME_SERIES',
  },
  {
    name: 'Right? How answers end',
    description: 'Answered, asked back, or found nothing.',
    view: 'scores-categorical',
    dimensions: by('stringValue'),
    metrics: [COUNT],
    filters: [only('name', 'finish')],
    chartType: 'BAR_TIME_SERIES',
  },
  {
    name: 'Right? Sources that did not hold',
    description: 'Citations dropped because they were not in what was found, and empty searches.',
    view: 'scores-numeric',
    dimensions: by('name'),
    metrics: [SUM],
    filters: [only('name', 'citations_dropped', 'empty_lookups')],
    chartType: 'LINE_TIME_SERIES',
  },
];

const FINISHES: Chart[] = [
  {
    name: 'Finishes? Runs',
    description: 'ERROR is a run that failed.',
    view: 'observations',
    dimensions: by('level'),
    metrics: [COUNT],
    filters: [RUNS],
    chartType: 'BAR_TIME_SERIES',
  },
  {
    name: 'Finishes? What cut runs short',
    description: 'The limit a run hit. None is a run that ended by itself.',
    view: 'scores-categorical',
    dimensions: by('stringValue'),
    metrics: [COUNT],
    filters: [only('name', 'stopped_by')],
    chartType: 'HORIZONTAL_BAR',
  },
  {
    name: 'Finishes? Shares',
    description: 'Of all runs: ended as planned, asked the person, asked for a yes.',
    view: 'scores-boolean',
    dimensions: by('name'),
    metrics: [SHARE],
    filters: [only('name', 'finished_as_planned', 'clarified', 'approval_asked')],
    chartType: 'HORIZONTAL_BAR',
  },
  {
    name: 'Finishes? Tools that failed',
    description: 'By tool.',
    view: 'observations',
    dimensions: by('name'),
    metrics: [COUNT],
    filters: [only('type', 'TOOL'), only('level', 'WARNING', 'ERROR')],
    chartType: 'HORIZONTAL_BAR',
  },
];

const MEMORY: Chart[] = [
  {
    name: 'Memory: saves that worked',
    description: 'Share of the meetings, chats and emails that became memory at the first try.',
    view: 'scores-boolean',
    dimensions: [],
    metrics: [SHARE],
    filters: [only('name', 'memory_saved')],
    chartType: 'NUMBER',
  },
  {
    name: 'Memory: what saves did',
    description: 'Records created, repeated, replaced, contradicting and fulfilled.',
    view: 'scores-numeric',
    dimensions: by('name'),
    metrics: [SUM],
    filters: [
      only(
        'name',
        'records_created',
        'records_duplicate',
        'records_superseded',
        'records_contradicting',
        'records_fulfilled',
      ),
    ],
    chartType: 'BAR_TIME_SERIES',
  },
  {
    name: 'Memory: time to save',
    description: 'By channel, in milliseconds: typical and slowest 5%.',
    view: 'observations',
    dimensions: by('traceName'),
    metrics: [COUNT, ...TIMES],
    filters: [SAVES],
    chartType: 'PIVOT_TABLE',
  },
  {
    name: 'Memory: from said to remembered',
    description: 'By channel, in milliseconds. A chat waits until it goes quiet.',
    view: 'scores-numeric',
    dimensions: by('traceName'),
    metrics: VALUES,
    filters: [only('name', 'memory_wait_ms')],
    chartType: 'PIVOT_TABLE',
  },
];

const COST_AND_SPEED: Chart[] = [
  {
    name: 'Cost: total',
    description: 'In dollars, for models with a known price.',
    view: 'observations',
    dimensions: [],
    metrics: [COST],
    filters: [CALLS],
    chartType: 'NUMBER',
  },
  {
    name: 'Cost: by task',
    view: 'observations',
    description: 'What the money goes to: answers, saving memory, live meetings.',
    dimensions: by('traceName'),
    metrics: [COST],
    filters: [CALLS],
    chartType: 'BAR_TIME_SERIES',
  },
  {
    name: 'Cost: per answer',
    description: 'By channel, in dollars: typical and dearest 5%.',
    view: 'scores-numeric',
    dimensions: by('traceName'),
    metrics: VALUES,
    filters: [only('name', 'cost_usd')],
    chartType: 'PIVOT_TABLE',
  },
  {
    name: 'Tokens: by model',
    description: 'In and out.',
    view: 'observations',
    dimensions: by('providedModelName'),
    metrics: [
      { measure: 'inputTokens', agg: 'sum' },
      { measure: 'outputTokens', agg: 'sum' },
    ],
    filters: [CALLS],
    chartType: 'PIVOT_TABLE',
  },
  {
    name: 'Speed: answers',
    description: 'By channel, in milliseconds: typical and slowest 5%.',
    view: 'observations',
    dimensions: by('traceName'),
    metrics: [COUNT, ...TIMES],
    filters: [RUNS],
    chartType: 'PIVOT_TABLE',
  },
  {
    name: 'Speed: live meetings',
    description: 'In milliseconds: to the first sound, to search, to the first words.',
    view: 'scores-numeric',
    dimensions: by('name'),
    metrics: VALUES,
    filters: [only('name', 'voice_first_sound_ms', 'voice_search_ms', 'voice_first_words_ms')],
    chartType: 'PIVOT_TABLE',
  },
  {
    name: 'Live meetings: how answers end',
    description: 'Answered, cut off, dropped or failed.',
    view: 'scores-categorical',
    dimensions: by('stringValue'),
    metrics: [COUNT],
    filters: [only('name', 'voice_outcome')],
    chartType: 'BAR_TIME_SERIES',
  },
  {
    name: 'Models: failed calls',
    description: 'After their retries, by reason.',
    view: 'observations',
    dimensions: by('name'),
    metrics: [COUNT],
    filters: [CALLS, only('level', 'ERROR')],
    chartType: 'BAR_TIME_SERIES',
  },
];

export const CHARTS: readonly Chart[] = [...RIGHT, ...FINISHES, ...MEMORY, ...COST_AND_SPEED];

/** Evals send their runs to the same project. They aren't live. */
export const LIVE_ONLY: Filter = {
  column: 'environment',
  operator: 'none of',
  type: 'stringOptions',
  value: ['eval'],
};
