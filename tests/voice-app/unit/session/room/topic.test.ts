import { createTopic } from '@voice-app/session/room/topic.ts';
import { expect, it } from 'vitest';

it('reads a follow-up with the questions before it, until a new one stands alone', () => {
  const topic = createTopic();
  topic.asked('what did Malik promise Jonas?');
  topic.asked('and when is it due?');
  expect(topic.inFull('who else knows about that?')).toBe(
    'what did Malik promise Jonas? and when is it due? who else knows about that?',
  );
  topic.asked('what is our office rent?');
  expect(topic.inFull('and why?')).toBe('what is our office rent? and why?');
  expect(topic.inFull('when do we launch Fernway?')).toBe('when do we launch Fernway?');
});
