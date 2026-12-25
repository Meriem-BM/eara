import { ResolveOutput } from '@eara/core';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

describe('ResolveOutput', () => {
  it('requires a target for every result except new', () => {
    expect(ResolveOutput.safeParse({ result: 'new', reason: 'first mention' }).success).toBe(true);
    expect(ResolveOutput.safeParse({ result: 'supersedes', reason: 'moved' }).success).toBe(false);
    expect(
      ResolveOutput.safeParse({ result: 'supersedes', targetId: testUuid(1), reason: 'moved' })
        .success,
    ).toBe(true);
  });
});
