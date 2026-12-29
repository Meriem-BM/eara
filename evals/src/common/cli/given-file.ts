import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

/** The file named on the command line. pnpm runs in evals/, but the path is from where you typed. */
export function givenFile(usage: string): string {
  const [given] = parseArgs({ allowPositionals: true }).positionals;
  if (given === undefined) throw new Error(`usage: ${usage}`);
  return resolve(process.env['INIT_CWD'] ?? process.cwd(), given);
}
