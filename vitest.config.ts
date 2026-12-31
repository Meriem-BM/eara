import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Integration tests read DB URLs from the environment; locally that's .env, in CI the job env.
if (existsSync('.env')) process.loadEnvFile('.env');

// The same server, but a database of the tests' own (`eara` → `eara_test`), which
// tests/support/global-setup.ts makes new each run.
for (const name of ['DATABASE_ADMIN_URL', 'DATABASE_URL', 'DATABASE_WORKER_URL']) {
  const value = process.env[name];
  if (value === undefined) continue;
  const url = new URL(value);
  if (!url.pathname.endsWith('_test')) url.pathname = `${url.pathname}_test`;
  process.env[name] = url.toString();
}

const from = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    // Same aliases as tests/tsconfig.json: how a test reaches a package's internals.
    alias: {
      '@core/': from('./packages/core/src/'),
      '@agent/': from('./packages/agent/src/'),
      '@guard/': from('./packages/guard/src/'),
      '@runtime/': from('./packages/runtime/src/'),
      '@prompts/': from('./packages/prompts/src/'),
      '@voice/': from('./packages/voice/src/'),
      '@memory/': from('./packages/memory/src/'),
      '@storage/': from('./packages/storage/src/'),
      '@llm/': from('./packages/llm/src/'),
      '@connect/': from('./packages/connect/src/'),
      '@integrations/': from('./packages/integrations/src/'),
      '@channels/': from('./packages/channels/src/'),
      '@web/': from('./apps/web/'),
      '@worker/': from('./apps/worker/src/'),
      '@voice-app/': from('./apps/voice/src/'),
      '@api/': from('./apps/api/src/'),
      '@demo/': from('./apps/demo/src/'),
      '@evals/': from('./evals/src/'),
      '@db/': from('./db/'),
      // Shared test helpers, not a package: tests/support.
      '@support/': from('./tests/support/'),
    },
  },
  test: {
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        // No network, no database: pure code, with fake models from tests/support/mocks.
        test: { name: 'unit', include: ['tests/*/unit/**/*.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/*/integration/**/*.test.ts'],
          globalSetup: ['tests/support/global-setup.ts'],
          // Files share one database; run them one at a time so fixtures can't collide.
          fileParallelism: false,
        },
      },
    ],
  },
});
