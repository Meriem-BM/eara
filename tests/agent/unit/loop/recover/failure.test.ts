import { classify, messageFor } from '@agent/loop/recover/failure.ts';
import { describe, expect, it } from 'vitest';

describe('failure kinds', () => {
  it.each([
    ['too_many_calls', 'read', 'refused'],
    ['unknown_tool', 'read', 'refused'],
    ['not_offered', 'read', 'refused'],
    ['needs_plan', 'action', 'refused'],
    ['invalid_input', 'read', 'repairable'],
    ['not_found', 'read', 'repairable'],
    ['unavailable', 'read', 'transient'],
    ['unavailable', 'action', 'effect_unknown'],
    ['forbidden', 'read', 'permanent'],
    ['out_of_time', 'read', 'permanent'],
  ] as const)('%s from a %s is %s', (code, effect, kind) => {
    expect(classify(code, effect)).toBe(kind);
  });

  it('tells the model what to do for each kind', () => {
    expect(messageFor('repairable', 'No item m9.')).toBe('No item m9.');
    expect(messageFor('permanent', 'Not allowed.')).toContain(
      'mark the part it was for as blocked',
    );
    expect(messageFor('transient', 'Google is unavailable')).toContain("Don't call it again");
    expect(messageFor('effect_unknown', 'Google is unavailable')).toContain(
      'may or may not have happened',
    );
  });
});
