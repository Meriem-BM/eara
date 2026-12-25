import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';

// One .env for the whole repo, at its root (Next reads only its own folder's).
const rootEnv = new URL('../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // In development @eara/core resolves to its TypeScript source.
  transpilePackages: ['@eara/core'],
  // Both write an AGENTS.md here. The one at the repo root is the only one.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
