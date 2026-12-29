import type { Chart } from '../types/chart.ts';
import { by, COUNT, only, SAVES, SHARE, SUM, TIMES, VALUES } from './measures.ts';

export const MEMORY: Chart[] = [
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
