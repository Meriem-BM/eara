import type { InterviewState } from '@eara/core';
import { INTERVIEW, STEPS } from './constants/questions.ts';
import type { InterviewMove, InterviewProgress, InterviewView } from './types/interview.ts';

// The onboarding interview: the founder introduces the company, one question at a time, on Telegram
// or in the web app. Pure: the caller stores the answers and saves the state.

const total = INTERVIEW.questions.length;

/** The question the founder is answering now, or null once the interview is over. */
export const currentQuestion = (state: InterviewState): string | null =>
  STEPS[state.step]?.question ?? null;

/** The question at this step, numbered. */
export const questionText = (step: number) =>
  `${step + 1}/${total}. ${INTERVIEW.questions[step] ?? ''}`;

/** /onboard: from the start, where it stopped, or again from the start once finished. */
export function startInterview(view: InterviewView): InterviewMove {
  if (!view.canEdit) return { kind: 'refuse', text: INTERVIEW.notOwner };
  const { name, role, company } = view.assistant;
  const step = view.state.step < total ? view.state.step : 0;
  const opening =
    step === 0
      ? `I'm ${name}, ${company}'s new ${role}. I'll ask you ${total} questions about the company. What you tell me here is shared with everyone at ${company}. Send /stop to pause.`
      : INTERVIEW.resumed;
  return { kind: 'ask', next: { step, active: true }, text: `${opening}\n\n${questionText(step)}` };
}

/** An answer came in: the next question, or the end. */
export function answeredInterview(state: InterviewState): InterviewProgress {
  const step = state.step + 1;
  return step < total
    ? { kind: 'ask', next: { step, active: true }, text: questionText(step) }
    : { kind: 'done', next: { step, active: false }, text: INTERVIEW.done };
}

/** What to ask Eara first, or null while the interview hasn't told it enough to answer. */
export const firstQuestion = ({ step }: InterviewState): string | null =>
  step < STEPS.length ? null : INTERVIEW.firstQuestion;
