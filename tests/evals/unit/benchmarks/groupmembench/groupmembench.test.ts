import { chatsOf } from '@evals/benchmarks/groupmembench/chats.ts';
import { channelsIn, questionsIn } from '@evals/benchmarks/groupmembench/source.ts';
import type { GroupMessage } from '@evals/benchmarks/schemas/groupmembench.ts';
import { describe, expect, it } from 'vitest';

const message = (index: number, author = 'User_1'): GroupMessage => ({
  msg_node: `M${String(index).padStart(3, '0')}`,
  content: `message ${index}`,
  author,
  role: 'Nurse',
  timestamp: new Date(Date.UTC(2025, 5, 29, 9, index)).toISOString().slice(0, 19),
  reply_to: null,
  phase_name: 'Planning',
  topic: 'Rota',
});

const read = (channels: Record<string, GroupMessage[]>) => channelsIn(JSON.stringify(channels));
const names = (people: ReadonlyArray<{ name: string }> | undefined) =>
  people?.map(({ name }) => name);

describe('GroupMemBench', () => {
  it('reads each channel in the order it was written, up to 30 messages at a time', () => {
    const messages = Array.from({ length: 31 }, (_, index) => message(index));

    const [chat] = chatsOf(read({ Ward: messages.toReversed() }), 'private');

    expect(chat?.map(({ input }) => input.messages.length)).toEqual([30, 1]);
    expect(chat?.[0]?.input.messages[0]).toMatchObject({
      externalId: 'M000',
      at: '2025-06-29T09:00:00.000Z',
    });
  });

  it('shows a channel only to who writes in it, unless every channel is open', () => {
    const channels = read({ Ward: [message(1, 'User_1')], Finance: [message(2, 'User_2')] });

    const audiences = (access: 'private' | 'open') =>
      chatsOf(channels, access).map(([batch]) => names(batch?.input.audience));

    expect(audiences('private')).toEqual([['User_1'], ['User_2']]);
    expect(audiences('open')).toEqual([
      ['User_1', 'User_2'],
      ['User_1', 'User_2'],
    ]);
  });

  it('reads one question a line, with its type', () => {
    const line = { id: 'q1', question: 'Who?', answer: 'Me', asking_user_id: 'User_1' };

    expect(questionsIn(`${JSON.stringify(line)}\n`, 'temporal')).toEqual([
      { ...line, type: 'temporal' },
    ]);
  });
});
