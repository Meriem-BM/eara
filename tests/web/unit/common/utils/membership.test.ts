import type { Memberships } from '@eara/core';
import { chooseMembership } from '@web/common/utils/membership.ts';
import { expect, it } from 'vitest';

const company = (n: number): Memberships[number] => ({
  workspaceId: `00000000-0000-4000-8000-00000000000${n}`,
  name: `Company ${n}`,
  role: 'member',
});
const [first, second, left] = [company(1), company(2), company(3)];

it('opens the company last chosen, as long as they still belong to it', () => {
  expect(chooseMembership([first, second], second.workspaceId)).toBe(second);
  expect(chooseMembership([first, second], undefined)).toBe(first);
  expect(chooseMembership([first, second], left.workspaceId)).toBe(first);
  expect(chooseMembership([], first.workspaceId)).toBeNull();
});
