import { describe, expect, it } from 'vitest';
import { EaraError, isEaraError } from './errors.ts';

describe('EaraError', () => {
  it('carries its code and is recognised by the guard', () => {
    const error = new EaraError('not_found', 'Thread not found');
    expect(error.code).toBe('not_found');
    expect(isEaraError(error)).toBe(true);
    expect(isEaraError(new Error('other'))).toBe(false);
  });
});
