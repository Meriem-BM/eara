import { membersCalled } from '@eara/core';
import { expect, it } from 'vitest';

it('finds a teammate whichever way their accents were typed', () => {
  const jose = { name: 'José Pérez'.normalize('NFC'), email: 'jose@fernway.test' };
  const omar = { name: 'Omar Haddad', email: 'omar@fernway.test' };
  const members = [jose, omar];
  expect(membersCalled(members, 'José Pérez'.normalize('NFD'))).toEqual([jose]);
  expect(membersCalled(members, 'josé'.normalize('NFD'))).toEqual([jose]);
});
