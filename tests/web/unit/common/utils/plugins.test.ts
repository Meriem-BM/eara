import { pluginsOf } from '@web/common/utils/plugins.ts';
import { expect, it } from 'vitest';

const repositoriesUrl = 'https://github.test/apps/eara/installations/new';

it('offers a plugin until it is added, and again once its access is lost', () => {
  const statusOf = (github: { account: string; status: 'active' | 'revoked' } | null) =>
    pluginsOf({ calendar: null, github: { github, repositoriesUrl } }).github.status;
  expect(statusOf(null)).toBe('available');
  expect(statusOf({ account: 'sara', status: 'active' })).toBe('connected');
  expect(statusOf({ account: 'sara', status: 'revoked' })).toBe('broken');
});
