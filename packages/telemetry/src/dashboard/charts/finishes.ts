import type { Chart } from '../types/chart.ts';
import { by, COUNT, only, RUNS, SHARE, TOOLS } from './measures.ts';

export const FINISHES: Chart[] = [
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
    filters: [TOOLS, only('level', 'WARNING', 'ERROR')],
    chartType: 'HORIZONTAL_BAR',
  },
];
