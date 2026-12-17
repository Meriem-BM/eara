import type { InterviewState } from '@eara/core';

// The onboarding interview: the founder introduces the company, one question at a
// time, in their Telegram chat or in the web app. Each answer becomes company
// knowledge. Pure: the caller stores answers and saves the state each move returns;
// both surfaces share that state, so the founder can switch between them.

// Each question carries an example answer, so the founder sees how much to write.
const STEPS = [
  {
    question: 'What does the company do, in a few sentences?',
    example:
      'We make scheduling software for dental clinics. Clinics use it to book patients, send reminders and fill cancelled slots. We are 12 people in Lyon, selling mostly in France and Belgium.',
  },
  {
    question: 'Who are your customers, and who are the most important ones right now?',
    example:
      'Independent dental clinics with 2 to 10 chairs. The most important right now: Dentalis (40 clinics, renewing in March) and Clinique du Parc, who are piloting the new reminders.',
  },
  {
    question: 'Who is on the team, and who decides what?',
    example:
      'Sara runs product and has the final say on the roadmap. Tom leads engineering. Ines handles sales and owns pricing. I decide on hiring and budget.',
  },
  {
    question: "What are this quarter's priorities?",
    example:
      'Ship online payments by the end of March, sign 20 new clinics, and halve support tickets.',
  },
  {
    question: 'What should I pay particular attention to?',
    example:
      'Anything a customer says about paying or cancelling, deadlines we agree to in meetings, and promises to follow up that nobody keeps.',
  },
  {
    question: 'Any words, names or abbreviations I should know?',
    example:
      '"DSO" is the Dentalis group account. "The review" is our Friday meeting. "Recall" is the reminder feature.',
  },
] as const;

export const INTERVIEW = {
  questions: STEPS.map((step) => step.question),
  done: "Thank you. That's a good start; I'll keep learning as we work together.",
  resumed: 'Picking up where we left off.',
  paused: 'Paused. Send /onboard to pick up where we left off.',
  notRunning: 'There is no interview running. Send /onboard to start one.',
  notOwner: 'Only the person who hired me can run the interview.',
} as const;

export interface InterviewView {
  /** Whether the person in the chat owns the workspace: only they run the interview. */
  canEdit: boolean;
  assistant: { name: string; role: string; company: string };
  state: InterviewState;
}

/** The interview moves on: the next question to ask, or the end. */
export interface InterviewProgress {
  kind: 'ask' | 'done';
  next: InterviewState;
  text: string;
}

export type InterviewMove = InterviewProgress | { kind: 'refuse'; text: string };

const total = INTERVIEW.questions.length;

/** The question the founder is answering now, or null once the interview is over. */
export const currentQuestion = (state: InterviewState): string | null =>
  STEPS[state.step]?.question ?? null;

/** An example answer to the current question, or null once the interview is over. */
export const currentExample = (state: InterviewState): string | null =>
  STEPS[state.step]?.example ?? null;

const ask = (step: number) => `${step + 1}/${total}. ${INTERVIEW.questions[step] ?? ''}`;

/** /onboard: from the start, where it stopped, or again from the start once finished. */
export function startInterview(view: InterviewView): InterviewMove {
  if (!view.canEdit) return { kind: 'refuse', text: INTERVIEW.notOwner };
  const { name, role, company } = view.assistant;
  const step = view.state.step < total ? view.state.step : 0;
  const opening =
    step === 0
      ? `I'm ${name}, ${company}'s new ${role}. I'll ask you ${total} questions about the company. What you tell me here is shared with everyone at ${company}. Send /stop to pause.`
      : INTERVIEW.resumed;
  return { kind: 'ask', next: { step, active: true }, text: `${opening}\n\n${ask(step)}` };
}

/** An answer came in: the next question, or the end. */
export function answeredInterview(state: InterviewState): InterviewProgress {
  const step = state.step + 1;
  return step < total
    ? { kind: 'ask', next: { step, active: true }, text: ask(step) }
    : { kind: 'done', next: { step, active: false }, text: INTERVIEW.done };
}
