import type {
  FinishedCall,
  FollowUpChoiceInput,
  FollowUpChooser,
  FollowUpInput,
  FollowUpWriter,
} from '@eara/core';
import { asData, asJson } from '@eara/guard';
import { z } from 'zod';
import { defineTask, promptOf } from '../setup/task.ts';

// The reason and the readings come first, so the model thinks before it decides.

const PlanWire = z.object({
  reason: z.string(),
  worthSending: z.boolean(),
  drafts: z.array(
    z.object({
      text: z.string(),
      promises: z.array(z.object({ words: z.string(), quote: z.string() })),
    }),
  ),
});

const ChoiceWire = z.object({
  readings: z.array(z.object({ draft: z.number(), reaction: z.string(), answer: z.boolean() })),
  best: z.number().nullable(),
  missing: z.string().nullable(),
});

/** Someone may be waiting for it in a chat, so a slow try is not repeated often. */
const WAITING = { retries: 1, reasoningEffort: 'low' } as const;

/** Writes three follow-ups to a call, or says that none is worth sending. */
export const followUpWriter = defineTask(
  { name: 'follow-up', timeoutMs: 40_000, ...WAITING },
  (task): FollowUpWriter => {
    const prompt = promptOf(task, PlanWire);

    return {
      version: prompt.version,
      write: (input, onCost) => prompt.run(writeMessage(input), { onCost }),
    };
  },
);

/** Reads the drafts as the person who gets one, and picks the one to send. */
export const followUpChooser = defineTask(
  { name: 'follow-up-choice', timeoutMs: 20_000, ...WAITING },
  (task): FollowUpChooser => {
    const prompt = promptOf(task, ChoiceWire);

    return {
      version: prompt.version,
      choose: async (input, onCost) => {
        const { readings, best, missing } = await prompt.run(choiceMessage(input), { onCost });
        // A draft it wouldn't answer, or that we never gave, is not a choice.
        const picked = readings.find(({ draft, answer }) => draft === best && answer);
        const position = (picked?.draft ?? 0) - 1;
        const text = missing?.trim() ?? '';
        return input.drafts[position] === undefined
          ? { best: null, missing: text === '' ? null : text }
          : { best: position, missing: null };
      },
    };
  },
);

const writeMessage = ({ call, sender, askerWords, previous, problems }: FollowUpInput) =>
  [
    ...callParts(call, sender, askerWords),
    ...(previous === null ? [] : [asData('previous', previous)]),
    ...(problems.length === 0 ? [] : [asData('problems', problems)]),
  ].join('\n\n');

const choiceMessage = ({ call, sender, askerWords, drafts }: FollowUpChoiceInput) =>
  [
    ...callParts(call, sender, askerWords),
    asData(
      'drafts',
      drafts.map((text, index) => ({ draft: index + 1, text })),
    ),
  ].join('\n\n');

const callParts = (
  { title, startedAt, guests, team, lines }: FinishedCall,
  sender: string,
  askerWords: readonly string[],
): string[] => [
  asData('call', { title, date: startedAt.toISOString().slice(0, 10), guests, team, lines }),
  `Sender: ${asJson(sender)}`,
  ...(askerWords.length === 0 ? [] : [asData('asked', askerWords)]),
];
