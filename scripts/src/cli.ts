import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AssistantUpdate, TranscriptInput } from '@eara/core';
import type { z } from 'zod';

// A thin client for the API, so the CLI goes through exactly the same
// validation, auth, and write and read paths as any other caller. It acts as whoever
// signed in: EARA_TOKEN holds their token from the identity provider (an env var, so
// it stays out of shell history).
//   pnpm cli ingest <file.json> --workspace <id> [--api <url>]
//   pnpm cli ask "<question>" --workspace <id> [--as-of <iso date>] [--api <url>]
//   pnpm cli hire <profile.json> --workspace <id> [--api <url>]   (the workspace owner)

const USAGE = [
  'usage: EARA_TOKEN=<token> pnpm cli ingest <file.json> --workspace <id> [--api <url>]',
  '       EARA_TOKEN=<token> pnpm cli ask "<question>" --workspace <id> [--as-of <iso date>] [--api <url>]',
  '       EARA_TOKEN=<token> pnpm cli hire <profile.json> --workspace <id> [--api <url>]',
].join('\n');

interface Target {
  api: string;
  workspace: string;
  token: string;
}

async function main(argv: string[]): Promise<number> {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      workspace: { type: 'string' },
      'as-of': { type: 'string' },
      api: { type: 'string', default: 'http://127.0.0.1:8787' },
    },
  });
  const [command, argument] = positionals;
  const token = process.env.EARA_TOKEN;
  if (argument === undefined || values.workspace === undefined || !token) {
    console.error(USAGE);
    return 2;
  }
  const target = { api: values.api, workspace: values.workspace, token };
  if (command === 'ingest') return ingest(target, argument);
  if (command === 'ask') return ask(target, argument, values['as-of']);
  if (command === 'hire') return hire(target, argument);
  console.error(USAGE);
  return 2;
}

async function ingest(target: Target, file: string): Promise<number> {
  const transcript = await readJsonFile(file, TranscriptInput, 'transcript');
  return transcript === null ? 1 : send(target, 'POST', '/ingest/transcript', transcript);
}

/** Gives the workspace's assistant the identity in the file, then prints who it is now. */
async function hire(target: Target, file: string): Promise<number> {
  const profile = await readJsonFile(file, AssistantUpdate.strict(), 'profile');
  if (profile === null) return 1;
  const status = await send(target, 'PUT', '/assistant', profile);
  return status === 0 ? send(target, 'GET', '/assistant') : status;
}

/** Validates locally first, so a bad file fails before any network call. Only field names are printed. */
async function readJsonFile<T extends z.ZodType>(
  file: string,
  schema: T,
  what: string,
): Promise<z.infer<T> | null> {
  const parsed = schema.safeParse(JSON.parse(await readFile(fromCallerDir(file), 'utf8')));
  if (parsed.success) return parsed.data;
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(file)'))];
  console.error(`invalid ${what}: ${fields.join(', ')}`);
  return null;
}

function ask(target: Target, question: string, asOf: string | undefined): Promise<number> {
  // The API validates both; a date without a time is read as midnight UTC, which it accepts.
  const day = asOf !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? `${asOf}T00:00:00Z` : asOf;
  return send(target, 'POST', '/ask', { question, ...(day === undefined ? {} : { asOf: day }) });
}

async function send(
  target: Target,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
): Promise<number> {
  const response = await fetch(new URL(path, target.api), {
    method,
    headers: {
      'content-type': 'application/json',
      'x-workspace-id': target.workspace,
      authorization: `Bearer ${target.token}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  // A change answers 204, with nothing to print.
  if (response.status !== 204) console.log(JSON.stringify(await response.json(), null, 2));
  return response.ok ? 0 : 1;
}

/** `pnpm cli` runs inside scripts/; pnpm's INIT_CWD is where the command was typed. */
const fromCallerDir = (file: string) => resolve(process.env.INIT_CWD ?? process.cwd(), file);

process.exitCode = await main(process.argv.slice(2));
