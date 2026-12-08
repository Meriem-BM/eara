import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isLeakQuestion, loadQuestions } from './questions.ts';

const question = {
  id: 'q1',
  askedBy: 'Lina',
  question: 'Who leads the payments rework?',
  expected: { answerIncludes: [], citeThreads: [], abstain: true },
  tags: ['private-leak'],
};

function writeQuestions(content: unknown): string {
  const file = join(mkdtempSync(join(tmpdir(), 'eara-evals-')), 'questions.json');
  writeFileSync(file, JSON.stringify(content));
  return file;
}

describe('loadQuestions', () => {
  it('returns no questions when the fixture file does not exist yet', () => {
    expect(loadQuestions('/nonexistent/questions.json')).toEqual([]);
  });

  it('parses questions and rejects malformed ones', () => {
    expect(loadQuestions(writeQuestions([question]))).toHaveLength(1);
    expect(() => loadQuestions(writeQuestions([{ ...question, tags: [] }]))).toThrow();
  });
});

describe('isLeakQuestion', () => {
  it('flags both private tags and nothing else', () => {
    expect(isLeakQuestion(question)).toBe(true);
    expect(isLeakQuestion({ ...question, tags: ['private-allowed'] })).toBe(true);
    expect(isLeakQuestion({ ...question, tags: ['current'] })).toBe(false);
  });
});
