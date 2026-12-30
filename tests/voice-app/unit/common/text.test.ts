import { sameWords } from '@voice-app/common/text.ts';
import { describe, expect, it } from 'vitest';

describe('same words', () => {
  it('tells two questions in a script without Latin letters apart', () => {
    expect(sameWords('我们什么时候发布？', '谁负责账单？')).toBe(false);
  });

  it('ignores case and punctuation in any language', () => {
    expect(sameWords('Léa a dit oui.', 'léa a dit oui')).toBe(true);
    expect(sameWords('Léa', 'La')).toBe(false);
  });
});
