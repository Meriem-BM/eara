import type { InterviewState } from '@eara/core';

// Each question carries an example answer, so the founder sees how much to write.
export const STEPS = [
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
