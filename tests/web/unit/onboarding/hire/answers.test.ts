import { readAnswer, readHour, readLanguage } from '@web/components/onboarding/hire/answers.ts';
import { questions } from '@web/components/onboarding/hire/questions.ts';
import { describe, expect, it } from 'vitest';

function question(field: string) {
  const found = questions.find((asked) => asked.field === field);
  if (!found) throw new Error(`No question for ${field}`);
  return found;
}

describe('answers to the hiring questions', () => {
  it('keeps punctuation within names and rejects empty and oversized answers', () => {
    expect(readAnswer(question('yourName'), '  A.J. Smith. ', 'spoken')).toBe('A.J. Smith');
    expect(readAnswer(question('companyName'), ' Acme Inc. ', 'typed')).toBe('Acme Inc.');
    expect(readAnswer(question('companyName'), '...', 'typed')).toBeNull();
    expect(readAnswer(question('assistantRole'), 'x'.repeat(81), 'typed')).toBeNull();
  });

  it('reads briefing times on the hour, and nothing else', () => {
    expect(readHour('Eight in the morning')).toBe('8');
    expect(readHour('8am')).toBe('8');
    expect(readHour('08:00')).toBe('8');
    expect(readHour('7 pm')).toBe('19');
    expect(readHour('noon')).toBe('12');
    expect(readHour('No briefing, thanks')).toBe('none');
    expect(readHour('8:30')).toBeNull();
    expect(readHour('sometime early')).toBeNull();
  });

  it('reads a language by name, its own name or its code', () => {
    expect(readLanguage('French please')).toBe('fr');
    expect(readLanguage('Español')).toBe('es');
    expect(readLanguage('de')).toBe('de');
    expect(readLanguage('Klingon')).toBeNull();
  });
});
