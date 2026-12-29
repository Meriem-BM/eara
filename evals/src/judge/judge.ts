import { EaraError, type TranscriptInput } from '@eara/core';
import { asData } from '@eara/guard';
import type { PromptedModel } from '@eara/llm';
import { z } from 'zod';

// The judge: grades answers against a reference, and matches extracted records to
// hand labels.

/** A grade that doesn't add up is asked for again this many times. */
const MAX_RETRIES = 2;

export interface AnswerToGrade {
  question: string;
  reference: string;
  answer: string;
  /** In the order the answer gave them. `index` is what the judge refers to. */
  citations: Array<{ index: number; itemId: string; quote: string }>;
  /** What the answer model was shown, in order. */
  shown: Array<{ id: string; type: 'record' | 'episode'; text: string }>;
}

export interface Verdict {
  verdict: boolean;
  reason: string;
}

export interface AnswerGrade {
  correct: Verdict;
  complete: Verdict;
  relevant: Verdict;
  faithful: { supported: number; claims: number; unsupported: string[] };
  citations: Array<{ index: number; supports: boolean }>;
}

export interface LabelToMatch {
  id: string;
  kind: string;
  description: string;
}

export interface RecordToMatch {
  id: string;
  kind: string;
  content: string;
}

export interface LabelMatch {
  labelId: string;
  recordIds: string[];
}

export interface RecordToCheck extends RecordToMatch {
  person: string | null;
}

export interface RecordCheck {
  recordId: string;
  true: boolean;
  rightPerson: boolean;
  reason: string;
}

/** A meeting as Eara got it: "by Friday" means nothing without its date. */
export type MeetingToCheck = Pick<TranscriptInput, 'title' | 'startedAt' | 'attendees' | 'turns'>;

export interface Judge {
  readonly version: string;
  /** The label-matching side: its results are cached per ingest under this version. */
  readonly recallVersion: string;
  gradeAnswer(input: AnswerToGrade): Promise<AnswerGrade>;
  /** Every label given, with the ids of the records that express it ([] when none). */
  matchLabels(
    labels: readonly LabelToMatch[],
    records: readonly RecordToMatch[],
  ): Promise<LabelMatch[]>;
  readonly memoryVersion: string;
  /** Each record against what was said. One the judge skipped is left out. */
  checkRecords(meeting: MeetingToCheck, records: readonly RecordToCheck[]): Promise<RecordCheck[]>;
}

const VerdictWire = z.object({ verdict: z.boolean(), reason: z.string() });
const GradeWire = z
  .object({
    correct: VerdictWire,
    complete: VerdictWire,
    relevant: VerdictWire,
    faithful: z.object({
      supported: z.number().int().nonnegative(),
      claims: z.number().int().nonnegative(),
      unsupported: z.array(z.string()),
    }),
    citations: z.array(z.object({ index: z.number().int(), supports: z.boolean() })),
  })
  .refine((grade) => grade.faithful.supported <= grade.faithful.claims, {
    message: 'more supported claims than claims',
  });
// The model sees records by position only, so it can't invent or garble an id.
const MatchWire = z.object({
  matches: z.array(z.object({ labelId: z.string(), recordIndexes: z.array(z.number().int()) })),
});

const ChecksWire = z.object({
  records: z.array(
    z.object({
      index: z.number().int(),
      true: z.boolean(),
      rightPerson: z.boolean(),
      reason: z.string(),
    }),
  ),
});

export function createJudge({
  grader,
  matcher,
  memory,
}: {
  grader: PromptedModel;
  /** Matches labels to records. */
  matcher: PromptedModel;
  /** Checks records against the meeting they came from. */
  memory: PromptedModel;
}): Judge {
  return {
    version: grader.version,
    recallVersion: matcher.version,
    memoryVersion: memory.version,
    gradeAnswer: async (input) => {
      const grade = await askAgain(grader, gradingMessage(input), GradeWire);
      const given = new Set(input.citations.map((citation) => citation.index));
      return {
        ...grade,
        citations: grade.citations.filter((citation) => given.has(citation.index)),
      };
    },
    matchLabels: async (labels, records) => {
      const wire = await askAgain(matcher, matchingMessage(labels, records), MatchWire);
      return labels.map((label) => {
        const indexes = wire.matches
          .filter((match) => match.labelId === label.id)
          .flatMap((match) => match.recordIndexes);
        const ids = indexes.flatMap((index) => records[index]?.id ?? []);
        return { labelId: label.id, recordIds: [...new Set(ids)] };
      });
    },
    checkRecords: async (meeting, records) => {
      const wire = await askAgain(memory, checkingMessage(meeting, records), ChecksWire);
      return records.flatMap(({ id }, position) => {
        const found = wire.records.find(({ index }) => index === position);
        if (found === undefined) return [];
        const { index: _, ...check } = found;
        return [{ recordId: id, ...check }];
      });
    },
  };
}

/** A judge's miscount is worth asking again: one bad grade must not cost a whole run. */
export async function askAgain<S extends z.ZodType>(
  model: PromptedModel,
  message: string,
  schema: S,
): Promise<z.infer<S>> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await model.ask(message, schema);
    } catch (error) {
      const malformed = error instanceof EaraError && error.code === 'model_output_invalid';
      if (!malformed || tries >= MAX_RETRIES) throw error;
    }
  }
}

const gradingMessage = (input: AnswerToGrade) =>
  [
    asData('question', input.question),
    '',
    asData('reference', input.reference),
    '',
    asData('answer', input.answer),
    '',
    asData('citations', input.citations),
    '',
    asData('shown', input.shown),
  ].join('\n');

const matchingMessage = (labels: readonly LabelToMatch[], records: readonly RecordToMatch[]) =>
  [
    asData('labels', labels),
    '',
    asData(
      'records',
      records.map((record, index) => ({ index, kind: record.kind, content: record.content })),
    ),
  ].join('\n');

const checkingMessage = (
  { title, startedAt, attendees, turns }: MeetingToCheck,
  records: readonly RecordToCheck[],
) =>
  [
    asData('meeting', {
      title,
      date: dayOf(startedAt),
      people: attendees.map(({ name }) => name),
      lines: turns.map(({ speaker, text }) => ({ speaker, text })),
    }),
    '',
    asData(
      'records',
      records.map(({ kind, person, content }, index) => ({ index, kind, person, content })),
    ),
  ].join('\n');

/** "Tuesday, 2026-12-29", in UTC. */
const dayOf = (startedAt: string): string => {
  const date = new Date(startedAt);
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  return `${weekday}, ${date.toISOString().slice(0, 10)}`;
};
