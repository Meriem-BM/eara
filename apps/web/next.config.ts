import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';

// One .env for the whole repo, at its root (Next reads only its own folder's).
const rootEnv = new URL('../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// No other site may show Eara in a frame, and a link away never carries an invite's address.
const SECURITY_HEADERS = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=63072000',
  // The interview can be answered out loud.
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
};

const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: '/:path*',
      headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })),
    },
  ],
  devIndicators: false,
  // In development @eara/core resolves to its TypeScript source.
  transpilePackages: ['@eara/core'],
  // Both write an AGENTS.md here. The one at the repo root is the only one.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
