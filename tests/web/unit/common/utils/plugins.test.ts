import { pluginsOf } from '@web/common/utils/plugins.ts';
import { expect, it } from 'vitest';

const ready = { ready: true, missing: [] };
const setup = { calendar: ready, github: ready };
const repositoriesUrl = 'https://github.test/apps/eara/installations/new';

it('offers a plugin until it is added, and again once its access is lost', () => {
  const statusOf = (github: { account: string; status: 'active' | 'revoked' } | null) =>
    pluginsOf({ setup, calendar: null, github: { github, repositoriesUrl } }).github.status;
  expect(statusOf(null)).toBe('available');
  expect(statusOf({ account: 'sara', status: 'active' })).toBe('connected');
  expect(statusOf({ account: 'sara', status: 'revoked' })).toBe('broken');
});

it('tells the owner which settings a server still needs', () => {
  const missing = { ready: false, missing: ['GITHUB_CLIENT_ID'] };
  const { github } = pluginsOf({
    setup: { ...setup, github: missing },
    calendar: null,
    github: null,
  });
  expect(github).toEqual({ status: 'not_set_up', detail: 'Add to .env: GITHUB_CLIENT_ID' });
});
