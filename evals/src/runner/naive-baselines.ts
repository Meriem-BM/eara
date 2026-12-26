import type { TranscriptInput } from '@eara/core';
import { asData } from '@eara/guard';
import type { PromptedModel } from '@eara/llm';
import { z } from 'zod';

// Two naive baselines, which answer without Eara's memory. When one of them does as well, the memory
// isn't earning its cost.

export interface TranscriptLine {
  meeting: string;
  date: string;
  speaker: string;
  text: string;
}

export const NAIVE_BASELINES = ['keyword search', 'whole history'] as const;

/** How many lines keyword search finds, and how many around each it reads too. */
const FOUND_LINES = 12;
const LINES_AROUND = 1;

const TranscriptAnswer = z.object({ found: z.boolean(), answer: z.string() });

/** Every line of the meetings this person was in, up to that day, oldest first. */
export const linesFor = (
  person: string,
  meetings: readonly TranscriptInput[],
  until: Date,
): TranscriptLine[] =>
  meetings
    .filter(({ attendees }) => attendees.some(({ name }) => name === person))
    .filter(({ startedAt }) => Date.parse(startedAt) <= until.getTime())
    .flatMap(({ title, startedAt, turns }) =>
      turns.map(({ speaker, text }) => ({
        meeting: title ?? 'Meeting',
        date: startedAt.slice(0, 10),
        speaker,
        text,
      })),
    );

/** The lines that share the most telling words with the question, and their neighbours. */
export function searchLines(
  question: string,
  transcript: readonly TranscriptLine[],
): TranscriptLine[] {
  const wordsOf = transcript.map(({ speaker, text }) => wordsIn(`${speaker} ${text}`));
  // A word in few lines says more than one in many.
  const weightOf = (word: string) => {
    const having = wordsOf.filter((words) => words.has(word)).length;
    return having === 0 ? 0 : Math.log(1 + wordsOf.length / having);
  };
  const asked = [...wordsIn(question)].map((word) => ({ word, weight: weightOf(word) }));
  const best = wordsOf
    .map((words, index) => ({
      index,
      score: asked.reduce((sum, { word, weight }) => sum + (words.has(word) ? weight : 0), 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, FOUND_LINES);
  return transcript.filter((_, index) =>
    best.some((found) => Math.abs(found.index - index) <= LINES_AROUND),
  );
}

export async function answerFromTranscript(
  model: PromptedModel,
  asked: { asker: string; question: string; today: Date },
  transcript: readonly TranscriptLine[],
): Promise<{ answer: string; abstained: boolean }> {
  const message = [
    asData('today', asked.today.toISOString().slice(0, 10)),
    asData('asker', asked.asker),
    asData('question', asked.question),
    asData('transcript', transcript),
  ].join('\n\n');
  const { found, answer } = await model.ask(message, TranscriptAnswer);
  return { answer, abstained: !found };
}

const wordsIn = (text: string): Set<string> =>
  new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
