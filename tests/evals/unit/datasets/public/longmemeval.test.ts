import { sampleOf } from '@evals/datasets/common/utils/sample.ts';
import { companyOf } from '@evals/datasets/public/longmemeval/company.ts';
import { parseLongMemEval } from '@evals/datasets/public/longmemeval/source.ts';
import { describe, expect, it } from 'vitest';

const item = (id: string, type: string, asked = '2023/04/12 (Wed) 09:00') => ({
  question_id: id,
  question_type: type,
  question: 'How many cats do I have?',
  answer: 2,
  question_date: asked,
  haystack_dates: ['2023/04/11 (Tue) 10:00', '2023/04/10 (Mon) 17:50'],
  haystack_sessions: [
    [{ role: 'user', content: 'I adopted a second cat.', has_answer: true }],
    [
      { role: 'user', content: 'I have a cat.' },
      { role: 'assistant', content: 'Lovely!' },
    ],
  ],
});
const parsed = (...items: ReturnType<typeof item>[]) => parseLongMemEval(JSON.stringify(items));

describe('LongMemEval questions', () => {
  it('become a memory of one person, the oldest chat first', () => {
    const [one] = parsed(item('a', 'multi-session'));
    if (one === undefined) throw new Error('nothing parsed');
    const { company, dataset } = companyOf(one);
    expect(dataset.meetings.map((meeting) => meeting.startedAt)).toEqual([
      '2023-04-10T17:50:00.000Z',
      '2023-04-11T10:00:00.000Z',
    ]);
    expect(dataset.meetings[0]?.turns.map(({ speaker }) => speaker)).toEqual([
      'Robin Vale',
      'Chat Assistant',
    ]);
    expect(dataset.questions[0]?.expected).toMatchObject({ reference: '2', abstain: false });
    expect(company.askDay).toBe('2023-04-12T09:00:00.000Z');
  });

  it('are asked after the last chat, and may go unanswered when the answer was never said', () => {
    const [early] = parsed(item('b_abs', 'multi-session', '2023/04/11 (Tue) 06:00'));
    if (early === undefined) throw new Error('nothing parsed');
    const { company, dataset } = companyOf(early);
    expect(company.askDay).toBe('2023-04-11T10:00:30.000Z');
    expect(dataset.questions[0]?.expected.abstain).toBe('either');
  });

  it('are sampled evenly over their types', () => {
    const items = parsed(item('a', 'x'), item('b', 'x'), item('c', 'x'), item('d', 'y'));
    expect(sampleOf(items, 3, (one) => one.question_type).map((one) => one.question_id)).toEqual([
      'a',
      'd',
      'b',
    ]);
  });
});
