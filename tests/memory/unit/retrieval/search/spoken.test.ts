import { planFromWords } from '@eara/memory';
import { expect, it } from 'vitest';

it('looks for the people and projects a question names, and for the asker', () => {
  const plan = planFromWords('what do I still owe Malik for Fernway?', [
    'Sara Lindqvist',
    'Malik Osei',
  ]);
  expect(plan).toMatchObject({
    searchText: 'what do I still owe Malik for Fernway?',
    people: ['Malik Osei', 'me'],
    entities: ['Malik', 'Fernway'],
  });
});

it('knows "My" at the start is the asker', () => {
  expect(planFromWords('My open tasks?', []).people).toEqual(['me']);
});
