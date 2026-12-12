import { EaraError } from '@eara/core';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { MAX_RETRIES } from '../../runtime/retry.ts';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';
import { taskVersion } from '../../runtime/version.ts';

// The eval judge. Not used by the product: it grades answers against a
// reference and matches extracted records to hand labels.

export interface AnswerToGrade {
  question: string;
  reference: string;
  answer: string;
  /** In the order the answer gave them; `index` is what the judge refers to. */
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

export interface JudgeOptions {
  model: LanguageModel;
  modelRef: string;
  /** A separate model for matching labels to records; the grading model when absent. */
  match?: { model: LanguageModel; modelRef: string };
  gradePrompt: string;
  matchPrompt: string;
  promptVersion: number;
  timeoutMs: number;
  /** Sent only when set: some models reject a temperature. */
  temperature?: number;
  telemetry: Telemetry;
}

export function createJudge(options: JudgeOptions): Judge {
  const grader = { model: options.model, modelRef: options.modelRef };
  const matcher = options.match ?? grader;
  const callOnce = <S extends z.ZodType>(
    target: { model: LanguageModel; modelRef: string },
    task: string,
    system: string,
    userMessage: string,
    schema: S,
  ) =>
    callStructured({
      task,
      model: target.model,
      modelRef: target.modelRef,
      system,
      userMessage,
      schema,
      timeoutMs: options.timeoutMs,
      telemetry: options.telemetry,
      ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
    });
  // A judge's miscount (more supported claims than claims) is worth asking again: one
  // bad grade must not cost a whole eval run. Bounded like every other retry.
  const call = async <S extends z.ZodType>(
    target: { model: LanguageModel; modelRef: string },
    task: string,
    system: string,
    userMessage: string,
    schema: S,
  ): Promise<z.infer<S>> => {
    for (let tries = 0; ; tries += 1) {
      try {
        return await callOnce(target, task, system, userMessage, schema);
      } catch (error) {
        const malformed = error instanceof EaraError && error.code === 'model_output_invalid';
        if (!malformed || tries >= MAX_RETRIES) throw error;
      }
    }
  };
  return {
    version: taskVersion('judge', options.promptVersion, options.gradePrompt, grader.modelRef),
    recallVersion: taskVersion(
      'judge-recall',
      options.promptVersion,
      options.matchPrompt,
      matcher.modelRef,
    ),
    gradeAnswer: async (input) => {
      const grade = await call(
        grader,
        'judge-answer',
        options.gradePrompt,
        gradingMessage(input),
        GradeWire,
      );
      const given = new Set(input.citations.map((citation) => citation.index));
      return {
        ...grade,
        citations: grade.citations.filter((citation) => given.has(citation.index)),
      };
    },
    matchLabels: async (labels, records) => {
      const wire = await call(
        matcher,
        'judge-recall',
        options.matchPrompt,
        matchingMessage(labels, records),
        MatchWire,
      );
      return labels.map((label) => {
        const indexes = wire.matches
          .filter((match) => match.labelId === label.id)
          .flatMap((match) => match.recordIndexes);
        const ids = indexes.flatMap((index) => records[index]?.id ?? []);
        return { labelId: label.id, recordIds: [...new Set(ids)] };
      });
    },
  };
}

const gradingMessage = (input: AnswerToGrade) =>
  [
    '<question>',
    input.question,
    '</question>',
    '',
    '<reference>',
    input.reference,
    '</reference>',
    '',
    '<answer>',
    input.answer,
    '</answer>',
    '',
    '<citations>',
    JSON.stringify(input.citations, null, 2),
    '</citations>',
    '',
    '<shown>',
    JSON.stringify(input.shown, null, 2),
    '</shown>',
  ].join('\n');

const matchingMessage = (labels: readonly LabelToMatch[], records: readonly RecordToMatch[]) =>
  [
    '<labels>',
    JSON.stringify(labels, null, 2),
    '</labels>',
    '',
    '<records>',
    JSON.stringify(
      records.map((record, index) => ({ index, kind: record.kind, content: record.content })),
      null,
      2,
    ),
    '</records>',
  ].join('\n');
