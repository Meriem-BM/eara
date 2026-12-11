import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { TranscriptInput } from '@eara/core';

// A thin client for the API, so the CLI goes through exactly the same
// validation, auth, and write and read paths as any other caller. It acts as whoever
// signed in: EARA_TOKEN holds their token from the identity provider (an env var, so
// it stays out of shell history).
//   pnpm cli ingest <file.json> --workspace <id> [--api <url>]
//   pnpm cli ask "<question>" --workspace <id> [--as-of <iso date>] [--api <url>]

const USAGE = [
  'usage: EARA_TOKEN=<token> pnpm cli ingest <file.json> --workspace <id> [--api <url>]',
  '       EARA_TOKEN=<token> pnpm cli ask "<question>" --workspace <id> [--as-of <iso date>] [--api <url>]',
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
  console.error(USAGE);
  return 2;
}

async function ingest(target: Target, file: string): Promise<number> {
  // Validate locally first, so a bad file fails before any network call. Only field names are printed.
  const parsed = TranscriptInput.safeParse(JSON.parse(await readFile(fromCallerDir(file), 'utf8')));
  if (!parsed.success) {
    const fields = [
      ...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(file)')),
    ];
    console.error(`invalid transcript: ${fields.join(', ')}`);
    return 1;
  }
  return send(target, '/ingest/transcript', parsed.data);
}

function ask(target: Target, question: string, asOf: string | undefined): Promise<number> {
  // The API validates both; a date without a time is read as midnight UTC, which it accepts.
  const day = asOf !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? `${asOf}T00:00:00Z` : asOf;
  return send(target, '/ask', { question, ...(day === undefined ? {} : { asOf: day }) });
}

async function send(target: Target, path: string, body: unknown): Promise<number> {
  const response = await fetch(new URL(path, target.api), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-workspace-id': target.workspace,
      authorization: `Bearer ${target.token}`,
    },
    body: JSON.stringify(body),
  });
  console.log(JSON.stringify(await response.json(), null, 2));
  return response.ok ? 0 : 1;
}

/** `pnpm cli` runs inside scripts/; pnpm's INIT_CWD is where the command was typed. */
const fromCallerDir = (file: string) => resolve(process.env.INIT_CWD ?? process.cwd(), file);

process.exitCode = await main(process.argv.slice(2));
