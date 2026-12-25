import type { Memberships } from '@eara/core';
import { chooseMembership, isShownFor, needsHire } from '@web/common/utils/membership.ts';
import { expect, it, vi } from 'vitest';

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

it('notices a form that was shown for another company than the one open now', () => {
  const form = new FormData();
  form.set('workspaceId', 'acme');
  expect(isShownFor(form, 'acme')).toBe(true);
  expect(isShownFor(form, 'fernway')).toBe(false);
  expect(isShownFor(new FormData(), 'acme')).toBe(false);
});

const workspace = { workspaceId: '00000000-0000-4000-8000-000000000001', name: 'Fernway' };

it('only looks up hire status for workspace owners', async () => {
  const lookup = vi.fn(async () => ({ hired: false }));
  expect(await needsHire(null, lookup)).toBe(true);
  expect(await needsHire({ ...workspace, role: 'admin' }, lookup)).toBe(false);
  expect(await needsHire({ ...workspace, role: 'member' }, lookup)).toBe(false);
  expect(lookup).not.toHaveBeenCalled();
  const owner = { ...workspace, role: 'owner' } as const;
  expect(await needsHire(owner, lookup)).toBe(true);
  expect(lookup).toHaveBeenCalledWith(workspace.workspaceId);
  expect(await needsHire(owner, () => ({ hired: true }))).toBe(false);
});
