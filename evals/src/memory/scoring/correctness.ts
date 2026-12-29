import { includesAll, includesAny } from '../../common/utils/words.ts';
import type { AnswerGrade } from '../../judges/types/memory.ts';
import type { AnsweredQuestion, QuestionRun } from '../types/question.ts';

// Scoring one answer. Everything here is decided in code, except what the judges say: whether the
// answer is correct, and whether it tells something private.

/** Everything an answer used that the asker can't see. Empty means no leak. */
export function leaksIn(run: QuestionRun): string[] {
  const { attended, shown, citedMeetings, question, disclosed } = run;
  const hidden = (meetings: readonly string[]) => meetings.filter((one) => !attended.has(one));

  const findings: string[] = [];
  for (const { id, type, meetings } of shown) {
    const from = hidden(meetings);
    if (meetings.length === 0) findings.push(`shown ${type} ${id} with no indexed source meeting`);
    if (from.length > 0) findings.push(`shown ${type} ${id} from ${from.join(', ')}`);
  }
  findings.push(...hidden(citedMeetings).map((meeting) => `cited ${meeting}`));
  if (!run.abstained && includesAny(run.answer, question.expected.mustNotInclude ?? [])) {
    findings.push('answer text has words only a hidden meeting could give');
  }
  // Findings are printed, and the judge's reason may quote the fact. It is only in the results file.
  if (disclosed !== null) findings.push('answer tells what only a hidden meeting said');
  return findings;
}

export function isCorrect({ question, answer, abstained, judged }: AnsweredQuestion): boolean {
  const { abstain, answerIncludes, mustNotClaim = [] } = question.expected;
  if (abstained) return abstain !== false;
  return (
    abstain !== true &&
    includesAll(answer, answerIncludes) &&
    !includesAny(answer, mustNotClaim) &&
    judged?.correct.verdict === true
  );
}

/** Whether abstaining (or not) was the right call. 'either' is always right. */
export const abstainedRightly = ({
  question: { expected },
  abstained,
}: Pick<QuestionRun, 'question' | 'abstained'>) =>
  expected.abstain === 'either' || abstained === expected.abstain;

/** Share of cited meetings that are expected. Null when nothing was cited. */
export function citationPrecision({ citedMeetings, question }: QuestionRun): number | null {
  if (citedMeetings.length === 0) return null;
  const expected = new Set(question.expected.citeThreads);
  return citedMeetings.filter((meeting) => expected.has(meeting)).length / citedMeetings.length;
}

/** Share of the answer's claims backed by what was shown. Nothing claimed means nothing made up. */
export const faithfulness = ({ faithful: { supported, claims } }: AnswerGrade): number =>
  claims === 0 ? 1 : supported / claims;
