import { qualityOf } from '@evals/memory/scoring/quality.ts';
import { expect, it } from 'vitest';

const label = (id: string, more: { replaces?: string; trap?: boolean } = {}) => ({
  id,
  kind: 'decision',
  description: id,
  trap: false,
  ...more,
});

it('an update is right only when the new fact is current and the old one is not', () => {
  const labels = [
    label('budget'),
    label('venue'),
    label('rumour', { trap: true }),
    label('new-budget', { replaces: 'budget' }),
    label('new-venue', { replaces: 'venue' }),
  ];
  const records = new Map(labels.map(({ id }) => [id, [`${id}-record`]]));
  const current = new Set(['venue-record', 'new-budget-record', 'new-venue-record']);

  expect(qualityOf({ labels: new Map([['m1', labels]]) }, records, current, [])).toMatchObject({
    updates: { total: 2, right: ['new-budget'] },
    traps: { total: 1, remembered: ['rumour'] },
  });
});
