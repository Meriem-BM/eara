import type { ResolveInput } from '@eara/core';
import { saveWithAnswers } from '@memory/ingestion/write/answers.ts';
import { said } from '@support/fixtures/conversations.ts';
import { SARA } from '@support/fixtures/people.ts';
import { fakeResolver } from '@support/mocks/models.ts';
import { expect, it } from 'vitest';

const question = (content: string): ResolveInput => ({
  candidate: said({ quote: 'We launch on December 1.', content, speaker: SARA.name }),
  existing: [],
});

it('stops asking when every try brings a new question, and saves what is left as new', async () => {
  let asked = 0;
  const resolver = fakeResolver(() => {
    asked += 1;
    if (asked > 20) throw new Error('still asking');
    return { result: 'new', reason: 'test' };
  });

  let tries = 0;
  const saved = await saveWithAnswers(resolver, async ({ classify }, allAnswered) => {
    tries += 1;
    const answer = await classify(question(`Launch plan ${tries}`));
    allAnswered();
    return answer.result;
  });

  expect(saved).toBe('new');
  expect(asked).toBe(tries - 1);
});
