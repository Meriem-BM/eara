import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { callStructured } from '../../runtime/structured-call.ts';
import type { Telemetry } from '../../runtime/telemetry.ts';

// The eval judge. Not used by the product: it grades answers against a
// reference and matches extracted records to hand labels.

export interface AnswerToGrade {
  question: string;
  reference: string;
  answer: string;
}

export interface AnswerGrade {
  correct: boolean;
  reason: string;
}

export interface LabelToMatch {
  id: string;
  kind: string;
  description: string;
}

export interface RecordToMatch {
  kind: string;
  content: string;
}

export interface Judge {
  readonly version: string;
  gradeAnswer(input: AnswerToGrade): Promise<AnswerGrade>;
  /** The ids of the labels that some record expresses. */
  matchLabels(
    labels: readonly LabelToMatch[],
    records: readonly RecordToMatch[],
  ): Promise<string[]>;
}

const GradeWire = z.object({ correct: z.boolean(), reason: z.string() });
const MatchWire = z.object({ found: z.array(z.string()) });

export interface JudgeOptions {
  model: LanguageModel;
  modelRef: string;
  gradePrompt: string;
  matchPrompt: string;
  promptVersion: number;
  timeoutMs: number;
  telemetry: Telemetry;
}

export function createJudge(options: JudgeOptions): Judge {
  const call = <S extends z.ZodType>(
    task: string,
    system: string,
    userMessage: string,
    schema: S,
  ) =>
    callStructured({
      task,
      model: options.model,
      modelRef: options.modelRef,
      system,
      userMessage,
      schema,
      timeoutMs: options.timeoutMs,
      telemetry: options.telemetry,
    });
  return {
    version: `judge@v${options.promptVersion}/${options.modelRef}`,
    gradeAnswer: async (input) =>
      call('judge-answer', options.gradePrompt, gradingMessage(input), GradeWire),
    matchLabels: async (labels, records) => {
      const wire = await call(
        'judge-recall',
        options.matchPrompt,
        matchingMessage(labels, records),
        MatchWire,
      );
      const known = new Set(labels.map((label) => label.id));
      return [...new Set(wire.found)].filter((id) => known.has(id));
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
  ].join('\n');

const matchingMessage = (labels: readonly LabelToMatch[], records: readonly RecordToMatch[]) =>
  [
    '<labels>',
    JSON.stringify(labels, null, 2),
    '</labels>',
    '',
    '<records>',
    JSON.stringify(records, null, 2),
    '</records>',
  ].join('\n');
