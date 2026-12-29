import type { PromptedModel } from '@eara/llm';
import { z } from 'zod';
import type {
  Channels,
  GroupMessage,
  GroupQuestion,
} from '../datasets/public/groupmembench/source.ts';

// GroupMemBench's own keyword search (BM25), written again from the authors' code: the ten
// best messages of every channel, whoever asks, and one model call to answer from them.

const FOUND = 10;
/** As in the library the authors use (rank-bm25). */
const K1 = 1.5;
const B = 0.75;
const EPSILON = 0.25;

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[a-z0-9_]+/g) ?? [];

/** The indexes of the texts that match the question best, the best first. */
export function createKeywordSearch(texts: readonly string[]) {
  const documents = texts.map((text) => {
    const words = wordsOf(text);
    return { length: words.length, counts: countsOf(words) };
  });
  const averageLength = documents.reduce((sum, { length }) => sum + length, 0) / documents.length;
  const weights = weightsOf(documents.map(({ counts }) => counts));

  return (question: string, count = FOUND): number[] => {
    const asked = wordsOf(question);
    return documents
      .map(({ length, counts }, index) => ({
        index,
        score: asked.reduce((sum, word) => {
          const times = counts.get(word) ?? 0;
          const spread = K1 * (1 - B + (B * length) / averageLength);
          return sum + ((weights.get(word) ?? 0) * times * (K1 + 1)) / (times + spread);
        }, 0),
      }))
      .toSorted((a, b) => b.score - a.score)
      .slice(0, count)
      .map(({ index }) => index);
  };
}

function countsOf(words: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** A rare word says more. One in over half the texts would count against them, so it gets a little. */
function weightsOf(documents: ReadonlyArray<ReadonlyMap<string, number>>): Map<string, number> {
  const having = countsOf(documents.flatMap((counts) => [...counts.keys()]));
  const weights = new Map(
    [...having].map(([word, count]) => [
      word,
      Math.log(documents.length - count + 0.5) - Math.log(count + 0.5),
    ]),
  );
  const average = [...weights.values()].reduce((sum, weight) => sum + weight, 0) / weights.size;
  return new Map(
    [...weights].map(([word, weight]) => [word, weight < 0 ? EPSILON * average : weight]),
  );
}

const Reply = z.object({ reasoning: z.string(), final: z.string() });

/** Answers a question from what keyword search finds for it. */
export function createKeywordAnswerer(model: PromptedModel, channels: Channels) {
  const messages = [...channels].flatMap(([channel, list]) =>
    list.map((message) => ({ channel, message })),
  );
  const search = createKeywordSearch(messages.map(({ message }) => message.content));

  return async ({ question, asking_user_id: asker }: GroupQuestion): Promise<string> => {
    const passages = search(`${asker} ${question}`)
      .flatMap((index) => messages[index] ?? [])
      .map(({ channel, message }, index) => `[${index + 1}] ${passageOf(channel, message)}`);
    const { final } = await model.ask(
      [
        `Asking user: ${asker}`,
        `Question:\n${question}`,
        `Retrieved passages:\n${passages.join('\n\n')}`,
        'Answer the question using the retrieved passages.',
      ].join('\n\n'),
      Reply,
    );
    return final;
  };
}

/** A message as the authors show it. */
const passageOf = (channel: string, message: GroupMessage): string => {
  const about = [
    `user=${message.author}`,
    `speaker_role=${message.role}`,
    `channel=${channel}`,
    `phase_name=${message.phase_name}`,
    `topic=${message.topic}`,
    `timestamp=${message.timestamp}`,
    ...(message.reply_to === null ? [] : [`reply_to=${message.reply_to}`]),
    `msg_node=${message.msg_node}`,
  ];
  return `[${about.join(' / ')}]\n${message.content.trim()}`;
};
