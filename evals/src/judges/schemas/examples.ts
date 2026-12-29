import { z } from 'zod';
import { Text } from '../../common/schemas/text.ts';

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
  known: z.array(Text).default([]),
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
export const JudgeExample = z.intersection(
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
