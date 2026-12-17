import { LANGUAGES } from '@web/common/constants/languages.ts';
import type { Question } from './questions.ts';

/** What was typed or said, as the value to keep; null when it doesn't answer the question. */
export function readAnswer(question: Question, text: string): string | null {
  if (question.kind === 'language') return readLanguage(text);
  if (question.kind === 'hour') return readHour(text);
  return readText(text, question.limit);
}

export function problemWith(question: Question): string {
  if (question.kind === 'language') return 'Pick one of the languages above.';
  if (question.kind === 'hour') {
    return 'Give a time on the hour, like 8 or 9am, or say “no briefing”.';
  }
  return `Keep it under ${question.limit} characters.`;
}

/** Without the full stop that dictation adds. */
export function readText(text: string, limit: number): string | null {
  const value = text
    .trim()
    .replace(/[.,!?。]+$/u, '')
    .trim();
  return value.length > 0 && value.length <= limit ? value : null;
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

/** "8", "08:00", "8 pm", "eight in the morning", "noon"; "none" for no briefing. */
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
