import { createPieceSplitter } from '@llm/tasks/voice/pieces.ts';
import { describe, expect, it } from 'vitest';

describe('spoken pieces', () => {
  it('lets the first clause go early, then whole sentences', () => {
    const pieces: string[] = [];
    const splitter = createPieceSplitter((piece) => pieces.push(piece));
    for (const token of 'The public beta, as planned, is on December 15. Lina owns it.'.split(
      /(?= )/,
    )) {
      splitter.push(token);
    }
    splitter.end();
    expect(pieces).toEqual(['The public beta, as planned,', 'is on December 15.', 'Lina owns it.']);
  });
});
