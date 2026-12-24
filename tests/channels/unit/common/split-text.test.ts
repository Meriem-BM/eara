import { splitText } from '@channels/common/split-text.ts';
import { expect, it } from 'vitest';

it('never makes an empty message, which the chat apps refuse', () => {
  const parts = splitText(`${'a'.repeat(10)}\n\n${'b'.repeat(12)}`, 10);
  expect(parts).toEqual(['a'.repeat(10), 'b'.repeat(10), 'bb']);
});
