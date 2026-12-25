import type { SensitiveKind } from '@eara/core';
import {
  createRedactor,
  DEFAULT_DETECTORS,
  type Detector,
  findAll,
  redactSecrets,
  type SecretKind,
} from '@eara/guard';
import { describe, expect, expectTypeOf, it } from 'vitest';

const employeeIds: Detector<'employee_id'> = {
  name: 'employee_ids',
  find: (text) => findAll(/\bEMP-\d{6}\b/g, text, 'employee_id'),
};

describe('a redactor built from detectors', () => {
  it('finds a kind of its own beside the defaults', () => {
    const redact = createRedactor<SecretKind | 'employee_id'>([...DEFAULT_DETECTORS, employeeIds]);
    expect(redact('EMP-004211 paid with 4111 1111 1111 1111')).toEqual({
      text: '[removed: employee_id] paid with [removed: card]',
      kinds: ['employee_id', 'card'],
    });
  });

  it('lets the more trusted detector keep a span two of them find', () => {
    const everything: Detector<'other'> = {
      name: 'everything',
      find: (text) => [{ start: 0, end: text.length, kind: 'other' }],
    };
    const redact = createRedactor<SecretKind | 'other'>([...DEFAULT_DETECTORS, everything]);
    expect(redact('4111 1111 1111 1111').kinds).toEqual(['card']);
  });

  it('changes nothing the second time', () => {
    const once = redactSecrets('password: Tr0ub4dor&3').text;
    expect(redactSecrets(once)).toEqual({ text: once, kinds: [] });
  });

  it('reports the same kinds core saves', () => {
    expectTypeOf<SecretKind>().toEqualTypeOf<SensitiveKind>();
  });
});
