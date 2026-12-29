import type { PromptedModel } from '@eara/llm';
import type { GroupMessage, GroupQuestion } from '../schemas/groupmembench.ts';
import { KeywordReply } from '../schemas/groupmembench.ts';
import type { Channels } from '../types/groupmembench.ts';
import { createKeywordSearch } from './keyword-search.ts';

// GroupMemBench's own way to answer: the ten best messages of every channel, whoever asks, and
// one model call to answer from them.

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
      KeywordReply,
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
