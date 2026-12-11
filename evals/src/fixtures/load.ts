import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TranscriptInput } from '@eara/core';
import { z } from 'zod';
import { type EvalQuestion, loadQuestions } from './questions.ts';

const DIR = join(import.meta.dirname, '../../fixtures/fernway');

export const Label = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  description: z.string().min(1),
});
export type Label = z.infer<typeof Label>;

export interface Fixtures {
  /** In the order they happened, which is the order they are ingested. */
  meetings: TranscriptInput[];
  /** Hand-labelled records, by meeting external id. */
  labels: Map<string, Label[]>;
  questions: EvalQuestion[];
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

export function loadFixtures(dir = DIR): Fixtures {
  const meetings = readdirSync(join(dir, 'meetings'))
    .filter((file) => file.endsWith('.json'))
    .map((file) => TranscriptInput.parse(readJson(join(dir, 'meetings', file))))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const labels = new Map(
    meetings.map((meeting) => [
      meeting.externalId,
      z.array(Label).parse(readJson(join(dir, 'labels', `${meeting.externalId}.json`))),
    ]),
  );
  return { meetings, labels, questions: loadQuestions(join(dir, 'questions.json')) };
}
