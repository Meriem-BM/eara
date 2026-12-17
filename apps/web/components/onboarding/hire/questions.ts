import { LANGUAGES } from '@web/common/constants/languages.ts';
import { languageLabel } from '@web/common/utils/languages.ts';
import { hourLabel } from '@web/common/utils/time.ts';

export interface Answers {
  yourName: string;
  companyName: string;
  assistantRole: string;
  language: string;
  /** "0" to "23", or "none" for no briefing. */
  briefingHour: string;
  assistantName: string;
}

export type Field = keyof Answers;

export interface Choice {
  label: string;
  value: string;
}

export interface Question {
  field: Field;
  /** What the assistant says. */
  prompt: string;
  kind: 'text' | 'language' | 'hour';
  limit: number;
  /** Quick answers offered under the question. */
  choices: readonly Choice[];
}

const same = (value: string): Choice => ({ label: value, value });

export const NO_ANSWERS: Answers = {
  yourName: '',
  companyName: '',
  assistantRole: '',
  language: '',
  briefingHour: '',
  assistantName: '',
};

export const questions: readonly Question[] = [
  {
    field: 'yourName',
    prompt: 'What should I call you?',
    kind: 'text',
    limit: 120,
    choices: [],
  },
  {
    field: 'companyName',
    prompt: 'And the company?',
    kind: 'text',
    limit: 120,
    choices: [],
  },
  {
    field: 'assistantRole',
    prompt: 'What role should I take there? Most teams start with Chief of Staff.',
    kind: 'text',
    limit: 80,
    choices: [same('Chief of Staff')],
  },
  {
    field: 'language',
    prompt: 'Which language should I work in?',
    kind: 'language',
    limit: 40,
    choices: LANGUAGES.map(({ code, label }) => ({ label, value: code })),
  },
  {
    field: 'briefingHour',
    prompt: 'Each morning I send you a short briefing. What time should it arrive?',
    kind: 'hour',
    limit: 40,
    choices: ['7', '8', '9', 'none'].map((value) => ({ label: briefingLabel(value), value })),
  },
  {
    field: 'assistantName',
    prompt: 'Last one: I don’t have a name yet. What would you like to call me?',
    kind: 'text',
    limit: 40,
    choices: ['Nova', 'Atlas', 'Sage'].map(same),
  },
];

/** An answer as the founder would say it back: labels, not codes. */
export function answerLabel(field: Field, value: string): string {
  if (field === 'language') return languageLabel(value);
  if (field === 'briefingHour') return briefingLabel(value);
  return value;
}

function briefingLabel(hour: string): string {
  return hour === 'none' ? 'No briefing' : hourLabel(Number(hour));
}
