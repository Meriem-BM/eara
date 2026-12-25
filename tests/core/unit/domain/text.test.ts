import { nameKey } from '@eara/core';
import { describe, expect, it } from 'vitest';

describe('name key', () => {
  it('makes the two Unicode forms of the same name one key', () => {
    expect(nameKey('José  Pérez')).toBe(nameKey(' josé pérez'));
  });
});
