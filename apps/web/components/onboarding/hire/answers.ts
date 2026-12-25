import { LANGUAGES } from '@web/common/constants/languages.ts';
import type { Question } from './questions.ts';

export type Given = 'typed' | 'spoken';

/** What was typed or said, as the value to keep. Null when it doesn't answer the question. */
export function readAnswer(question: Question, text: string, given: Given): string | null {
  if (question.kind === 'language') return readLanguage(text);
  if (question.kind === 'hour') return readHour(text);
  return readText(given === 'spoken' ? withoutFullStop(text) : text, question.limit);
}

export function problemWith(question: Question): string {
  if (question.kind === 'language') return 'Pick one of the languages above.';
  if (question.kind === 'hour') {
    return 'Give a time on the hour, like 8 or 9am, or say “no briefing”.';
  }
  return `Keep it under ${question.limit} characters.`;
}

/** Dictation adds one. A typed one is meant, as in "Acme Inc." */
const withoutFullStop = (text: string) => text.trim().replace(/[.,!?。]+$/u, '');

function readText(text: string, limit: number): string | null {
  const value = text.trim();
  const saysSomething = /[\p{L}\p{N}]/u.test(value);
  return saysSomething && value.length <= limit ? value : null;
}

/** "French", "français" or "fr" → "fr" */
export function readLanguage(text: string): string | null {
  const said = text.trim().toLowerCase();
  const found = LANGUAGES.find(
    ({ code, label, spoken }) =>
      code === said || label.toLowerCase() === said || spoken.some((word) => said.includes(word)),
  );
  return found?.code ?? null;
}

const NUMBERS = [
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

/** "8", "08:00", "8 pm", "eight in the morning", "noon", or "none" for no briefing. */
export function readHour(text: string): string | null {
  const said = text.trim().toLowerCase();
  if (/^(none|no|nope|skip|no briefing|never)\b/.test(said)) return 'none';
  if (/\bnoon\b|\bmidday\b/.test(said)) return '12';
  if (/\bmidnight\b/.test(said)) return '0';

  const hour = hourIn(said);
  if (hour === null || hour > 23) return null;
  const evening = /\b(pm|p\.m\.|evening|afternoon|night)\b/.test(said);
  const morning = /\b(am|a\.m\.|morning)\b/.test(said);
  if (evening && hour < 12) return String(hour + 12);
  if (morning && hour === 12) return '0';
  return String(hour);
}

function hourIn(said: string): number | null {
  const digits = said.match(/(?<!\d)(\d{1,2})(?:[:h.](\d{2}))?(?!\d)/);
  if (digits !== null) {
    const onTheHour = digits[2] === undefined || digits[2] === '00';
    return onTheHour ? Number(digits[1]) : null;
  }
  const word = NUMBERS.findIndex((number) => new RegExp(`\\b${number}\\b`).test(said));
  return word === -1 ? null : word + 1;
}
