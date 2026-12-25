import type { InterviewState } from '@eara/core';

// Each question carries what its answer is about, and an example so the founder sees how much to
// write.
export const STEPS = [
  {
    topic: 'What {company} does',
    question: 'What does the company do, in a few sentences?',
    example: 'We make scheduling software for dental clinics. We are 12 people in Lyon.',
  },
  {
    topic: 'Customers',
    question: 'Who are your customers, and who are the most important ones right now?',
    example:
      'Independent dental clinics. The most important right now is Dentalis, who renew in March.',
  },
  {
    topic: 'Who decides',
    question: 'Who is on the team, and who decides what?',
    example: 'Sara owns pricing. Omar leads engineering. I decide on hiring and budget.',
  },
  {
    topic: 'Priorities',
    question: "What are this quarter's priorities?",
    example: 'Ship online payments by the end of March, and sign 20 new clinics.',
  },
  {
    topic: 'Watch for',
    question: 'What should I pay particular attention to?',
    example: 'Anything a customer says about cancelling, and promises nobody follows up.',
  },
  {
    topic: 'Words you use',
    question: 'Any words, names or abbreviations I should know?',
    example: '“The review” is our Friday meeting. “DSO” is the Dentalis group account.',
  },
] as const;

export const INTERVIEW = {
  questions: STEPS.map((step) => step.question),
  done: "Thank you. That's a good start; I'll keep learning as we work together.",
  resumed: 'Picking up where we left off.',
  paused: 'Paused. Send /onboard to pick up where we left off.',
  /** Suggested once the interview is over: one of its own questions, asked back. */
  firstQuestion: "What are this quarter's priorities?",
  tellMe:
    'You can also just tell me things, like "I promised Ana the contract by Friday". What you send me here stays between us.',
  onTheWeb: "it's on your Eara home page in the web app.",
  onTelegram: 'send /onboard and I will ask you one question at a time.',
  notRunning: 'There is no interview running. Send /onboard to start one.',
  notOwner: 'Only the person who hired me can run the interview.',
} as const;

/** What to ask Eara first, or null while the interview hasn't told it enough to answer. */
export const firstQuestion = ({ step }: InterviewState): string | null =>
  step < STEPS.length ? null : INTERVIEW.firstQuestion;
