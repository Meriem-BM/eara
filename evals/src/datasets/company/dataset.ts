import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { TranscriptInput } from '@eara/core';
import { z } from 'zod';
import { Text } from '../common/types/text.ts';
import { readJson } from '../common/utils/json.ts';
import { type EvalQuestion, loadQuestions } from './questions.ts';

// What a company said, what should be remembered of it, and what we ask about it.

const Label = z.object({
  id: Text,
  kind: Text,
  description: Text,
  /** The label of the earlier fact this one replaces. */
  replaces: Text.optional(),
  /** Said, but not to be remembered: a joke, a rumour, a suggestion nobody took up. */
  trap: z.boolean().default(false),
});
export type Label = z.infer<typeof Label>;

export interface Dataset {
  /** In the order they happened, which is the order they are ingested. */
  meetings: TranscriptInput[];
  /** Hand-labelled records, by meeting external id. */
  labels: Map<string, Label[]>;
  questions: EvalQuestion[];
}

/** Everything in a company's folder (`company.dir`), with every label it names checked. */
export function loadDataset(dir: string): Dataset {
  const meetings = loadMeetings(join(dir, 'meetings'));
  const labels = new Map(
    meetings.map(({ externalId }) => [
      externalId,
      readJson(join(dir, 'labels', `${externalId}.json`), z.array(Label)),
    ]),
  );
  const questions = loadQuestions(join(dir, 'questions.json'));

  checkLabelNames([...labels.values()].flat(), questions);
  return { meetings, labels, questions };
}

const loadMeetings = (dir: string): TranscriptInput[] =>
  readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => readJson(join(dir, file), TranscriptInput))
    .toSorted((a, b) => a.startedAt.localeCompare(b.startedAt));

/** Stops on a label that is named somewhere but doesn't exist. */
function checkLabelNames(labels: readonly Label[], questions: readonly EvalQuestion[]): void {
  const known = new Set(labels.map(({ id }) => id));
  for (const { id, replaces } of labels) {
    if (replaces !== undefined && !known.has(replaces)) {
      throw new Error(`label ${id}: replaces unknown label ${replaces}`);
    }
  }
  for (const { id, expected } of questions) {
    const unknown = expected.evidence.find((label) => !known.has(label));
    if (unknown !== undefined) throw new Error(`question ${id}: unknown evidence label ${unknown}`);
  }
}
