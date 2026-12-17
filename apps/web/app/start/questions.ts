export const LANGUAGES = [
  { code: 'en', label: 'English', spoken: ['english'] },
  { code: 'fr', label: 'Français', spoken: ['french', 'francais', 'français'] },
  { code: 'ar', label: 'العربية', spoken: ['arabic'] },
  { code: 'es', label: 'Español', spoken: ['spanish', 'espanol', 'español'] },
  { code: 'de', label: 'Deutsch', spoken: ['german', 'deutsch'] },
] as const;

export interface Answers {
  yourName: string;
  companyName: string;
  assistantRole: string;
  language: string;
  /** A whole hour, "0" to "23", or "none" for no briefing. */
  briefingHour: string;
  assistantName: string;
}

export type Field = keyof Answers;

export interface Question {
  field: Field;
  /** What the assistant says. Its own name is filled in where it appears. */
  prompt: string;
  /** Text answers are free; a choice must be one of the chips (or something that reads as one). */
  kind: 'text' | 'language' | 'hour';
  limit: number;
}

export const questions: readonly Question[] = [
  { field: 'yourName', prompt: 'What should I call you?', kind: 'text', limit: 120 },
  { field: 'companyName', prompt: 'And the company?', kind: 'text', limit: 120 },
  {
    field: 'assistantRole',
    prompt: 'What role should I take there? Most teams start with Chief of Staff.',
    kind: 'text',
    limit: 80,
  },
  { field: 'language', prompt: 'Which language should I work in?', kind: 'language', limit: 40 },
  {
    field: 'briefingHour',
    prompt: 'Each morning I send you a short briefing. What time should it arrive?',
    kind: 'hour',
    limit: 40,
  },
  {
    field: 'assistantName',
    prompt: 'Last one: I don’t have a name yet. What would you like to call me?',
    kind: 'text',
    limit: 40,
  },
];

export const BRIEFING_CHOICES = ['7', '8', '9', 'none'] as const;

export const hourLabel = (hour: string) =>
  hour === 'none' ? 'No briefing' : `${hour.padStart(2, '0')}:00`;

export const languageLabel = (code: string) =>
  LANGUAGES.find((language) => language.code === code)?.label ?? code;

/** A spoken or typed answer, cleaned: no trailing full stop, within the field's limit. */
export function spokenAnswer(question: Question, transcript: string) {
  const value = transcript
    .trim()
    .replace(/[.,!?。]+$/u, '')
    .trim();
  return value.length > 0 && value.length <= question.limit ? value : null;
}

/** "French", "français" or "fr" → "fr". */
export function readLanguage(text: string): string | null {
  const said = text.trim().toLowerCase();
  const found = LANGUAGES.find(
    (language) =>
      language.code === said ||
      language.label.toLowerCase() === said ||
      language.spoken.some((word) => said.includes(word)),
  );
  return found?.code ?? null;
}

const NUMBER_WORDS = [
  'midnight',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];

/**
 * A briefing time, on the hour: "8", "08:00", "8am", "8 pm", "eight in the morning", "noon".
 * "none", "no" or "skip" mean no briefing. Anything off the hour, or unclear, is null.
 */
export function readHour(text: string): string | null {
  const said = text.trim().toLowerCase();
  if (/^(none|no|nope|skip|no briefing|never)\b/.test(said)) return 'none';
  if (/\bnoon\b|\bmidday\b/.test(said)) return '12';
  if (/\bmidnight\b/.test(said)) return '0';
  let hour: number | null = null;
  const digits = said.match(/(?<!\d)(\d{1,2})(?:[:h.](\d{2}))?(?!\d)/);
  if (digits) {
    if (digits[2] !== undefined && digits[2] !== '00') return null;
    hour = Number(digits[1]);
  } else {
    const word = NUMBER_WORDS.findIndex(
      (name, index) => index > 0 && new RegExp(`\\b${name}\\b`).test(said),
    );
    if (word > 0) hour = word;
  }
  if (hour === null || hour > 23) return null;
  const evening = /\b(pm|p\.m\.|evening|afternoon|night)\b/.test(said);
  const morning = /\b(am|a\.m\.|morning)\b/.test(said);
  if (evening && hour < 12) hour += 12;
  if (morning && hour === 12) hour = 0;
  return String(hour);
}
