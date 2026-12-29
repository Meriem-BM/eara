import type { Chart } from '../types/chart.ts';
import { by, COUNT, only, SHARE, SUM } from './measures.ts';

export const RIGHT: Chart[] = [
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
