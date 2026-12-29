import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { TranscriptInput } from '@eara/core';
import { z } from 'zod';
import { EvalQuestion, Label } from '../schemas/dataset.ts';
import type { Dataset } from '../types/dataset.ts';
import { readJson } from '../utils/json.ts';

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

const loadQuestions = (file: string): EvalQuestion[] =>
  existsSync(file) ? readJson(file, z.array(EvalQuestion)) : [];
