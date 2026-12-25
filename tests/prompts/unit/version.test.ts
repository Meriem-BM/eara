import { versionLabel } from '@eara/prompts';
import { describe, expect, it } from 'vitest';

describe('versionLabel', () => {
  it('names the task, the prompt version, a short hash of the prompt text and the model', () => {
    expect(versionLabel('extract', 1, 'PROMPT', 'openai:m')).toMatch(
      /^extract@v1-[0-9a-f]{6}\/openai:m$/,
    );
  });

  it('stays the same for the same prompt, and changes when the prompt text does', () => {
    const before = versionLabel('extract', 1, 'Rule: quote exactly.', 'openai:m');
    expect(versionLabel('extract', 1, 'Rule: quote exactly.', 'openai:m')).toBe(before);
    expect(versionLabel('extract', 1, 'Rule: quote exactly!', 'openai:m')).not.toBe(before);
  });
});
