import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Integration tests read DB URLs from the environment; locally that's .env, in CI the job env.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: [
            'packages/*/src/**/*.test.ts',
            'apps/*/src/**/*.test.ts',
            'evals/src/**/*.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
          // Files share one database; run them one at a time so fixtures can't collide.
          fileParallelism: false,
        },
      },
    ],
  },
});
