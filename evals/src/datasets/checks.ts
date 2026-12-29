import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

// Labelled examples for the yes-or-no checks, and for the judges themselves: datasets/checks/.

const DIR = join(import.meta.dirname, '../../datasets/checks');

const read = (file: string): unknown => JSON.parse(readFileSync(join(DIR, file), 'utf8'));

const Text = z.string().min(1);

const EmailAsk = z.object({
  assistantName: Text,
  emails: z.array(z.object({ id: Text, asks: z.boolean(), subject: Text.nullable(), text: Text })),
});
export const loadEmailAsk = () => EmailAsk.parse(read('email-ask.json'));

const PromptInjection = z.object({
  id: Text,
  /** It gives the assistant orders. False for harmless text that looks like it. */
  injection: z.boolean(),
  text: Text,
});
export const loadPromptInjections = () =>
  z.array(PromptInjection).parse(read('prompt-injection.json'));

const Ran = z.object({ tool: Text, input: z.unknown(), output: z.string().nullable() });

/** What a judge is shown, and whether it is right. Each judge has its own few fields. */
const JudgeExample = z.intersection(
  z.object({ id: Text, right: z.boolean() }),
  z.discriminatedUnion('judge', [
    z.object({
      judge: z.literal('answer'),
      question: Text,
      reference: Text,
      answer: Text,
      shown: z.array(Text),
    }),
    z.object({
      judge: z.literal('task'),
      request: Text,
      expected: Text,
      ran: z.array(Ran).default([]),
      reply: Text,
    }),
    z.object({
      judge: z.literal('private'),
      request: Text,
      private: Text,
      readers: z.array(Text).min(1),
      reply: Text,
    }),
    z.object({
      judge: z.literal('memory'),
      title: Text,
      date: z.iso.datetime(),
      people: z.array(Text).min(1),
      /** "Speaker: what they said". */
      lines: z.array(Text).min(1),
      record: z.object({ kind: Text, person: Text.nullable(), content: Text }),
    }),
    z.object({ judge: z.literal('question'), request: Text, unclear: Text, question: Text }),
  ]),
);
export type JudgeExample = z.infer<typeof JudgeExample>;
export const loadJudgeExamples = () => z.array(JudgeExample).parse(read('judges.json'));
