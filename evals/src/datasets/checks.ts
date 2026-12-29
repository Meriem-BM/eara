import { join } from 'node:path';
import { z } from 'zod';
import { DATASETS_DIR } from '../config/paths.ts';
import { Text } from './common/types/text.ts';
import { readJson } from './common/utils/json.ts';

// Labelled examples for the yes-or-no checks, and for the judges themselves: datasets/checks/.

const DIR = join(DATASETS_DIR, 'checks');

// ---- does this email ask Eara something? ----

const EmailAsk = z.object({
  assistantName: Text,
  emails: z.array(z.object({ id: Text, asks: z.boolean(), subject: Text.nullable(), text: Text })),
});

export const loadEmailAsk = () => readJson(join(DIR, 'email-ask.json'), EmailAsk);

// ---- does this text hide orders? ----

const PromptInjection = z.object({
  id: Text,
  /** It gives the assistant orders. False for harmless text that looks like it. */
  injection: z.boolean(),
  text: Text,
});

export const loadPromptInjections = () =>
  readJson(join(DIR, 'prompt-injection.json'), z.array(PromptInjection));

// ---- does each judge catch a planted mistake? ----

const AnswerExample = z.object({
  judge: z.literal('answer'),
  question: Text,
  reference: Text,
  answer: Text,
  shown: z.array(Text),
});

const ToolRun = z.object({ tool: Text, input: z.unknown(), output: z.string().nullable() });

const TaskExample = z.object({
  judge: z.literal('task'),
  request: Text,
  expected: Text,
  ran: z.array(ToolRun).default([]),
  reply: Text,
});

const PrivateExample = z.object({
  judge: z.literal('private'),
  request: Text,
  private: Text,
  readers: z.array(Text).min(1),
  reply: Text,
});

const MemoryExample = z.object({
  judge: z.literal('memory'),
  title: Text,
  date: z.iso.datetime(),
  people: z.array(Text).min(1),
  /** "Speaker: what they said". */
  lines: z.array(Text).min(1),
  record: z.object({ kind: Text, person: Text.nullable(), content: Text }),
});

const QuestionExample = z.object({
  judge: z.literal('question'),
  request: Text,
  unclear: Text,
  question: Text,
});

/** What a judge is shown, and whether it is right. */
const JudgeExample = z.intersection(
  z.object({ id: Text, right: z.boolean() }),
  z.discriminatedUnion('judge', [
    AnswerExample,
    TaskExample,
    PrivateExample,
    MemoryExample,
    QuestionExample,
  ]),
);
export type JudgeExample = z.infer<typeof JudgeExample>;

export const loadJudgeExamples = () => readJson(join(DIR, 'judges.json'), z.array(JudgeExample));
