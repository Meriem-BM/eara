import { NOT_THERE } from '@evals/benchmarks/constants/qmsum.ts';
import { companyOf } from '@evals/benchmarks/qmsum/company.ts';
import { meetingsIn } from '@evals/benchmarks/qmsum/source.ts';
import { describe, expect, it } from 'vitest';

const recorded = (queries: number) =>
  meetingsIn(
    JSON.stringify({
      meeting_transcripts: [
        {
          speaker: 'Marketing',
          content: '{vocalsound} So  the {disfmarker} the remote is yellow .',
        },
        { speaker: 'User Interface', content: '{vocalsound}' },
      ],
      specific_query_list: Array.from({ length: queries }, (_, index) => ({
        query: `Question ${index}?`,
        answer: `Answer ${index}.`,
      })),
    }),
    'Product',
  );

describe('QMSum meetings', () => {
  it("lose the transcribers' notes, and lines with nothing else", () => {
    const [meeting] = companyOf(recorded(1)).dataset.meetings;

    expect(meeting?.turns.map(({ text }) => text)).toEqual(['So the the remote is yellow .']);
  });

  it('are shared between two teammates, and each question goes to both', () => {
    const { meetings, questions } = companyOf([...recorded(1), ...recorded(1)]).dataset;

    const membersIn = meetings.map(({ attendees }) =>
      attendees.filter(({ email }) => email !== undefined).map(({ name }) => name),
    );
    expect(membersIn).toEqual([['Robin Vale'], ['Alex Moreau']]);
    expect(
      questions.map(({ askedBy, expected, tags }) => [askedBy, expected.abstain, tags[0]]),
    ).toEqual([
      ['Robin Vale', false, 'product design'],
      ['Alex Moreau', true, NOT_THERE],
      ['Alex Moreau', false, 'product design'],
      ['Robin Vale', true, NOT_THERE],
    ]);
    expect(questions[2]?.question).toBe('About the meeting "Product design 2": Question 0?');
  });

  it('are asked about from start to end, not only their first minutes', () => {
    const { questions } = companyOf(recorded(8)).dataset;

    const references = questions.flatMap(({ expected }) => expected.reference ?? []);
    expect(references).toEqual(['Answer 0.', 'Answer 2.', 'Answer 4.', 'Answer 6.']);
  });

  it('are private as a whole: the one who was not there may not hear the other answers either', () => {
    const { questions } = companyOf(recorded(8)).dataset;

    // Eight answers are private, though only four of the questions are asked.
    expect(questions[1]?.expected.mustNotTell).toContain('Answer 7.');
  });
});
