import { needsHire } from '@web/common/utils/onboarding.ts';
import { expect, it, vi } from 'vitest';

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
