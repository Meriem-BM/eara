import type { RecapWriter, WrittenRecap } from '@eara/core';
import { problemsInRecap } from './check.ts';
import { dayInWords } from './days.ts';
import type { RecapRequest } from './types/recap.ts';

/** The first one, and one more time with what was wrong with it. */
const TRIES = 2;

/** The email someone gets after a meeting. Null when none came out that holds up. */
export async function writeRecap(
  writer: RecapWriter,
  { call, noted, reader }: RecapRequest,
): Promise<WrittenRecap | null> {
  const promised = noted.promised.map(({ text, due }) =>
    due === null ? text : `${text} (due ${dayInWords(due)})`,
  );
  const input = { call, noted: { decided: noted.decided, promised }, reader };

  let problems: string[] = [];
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const recap = await writer.write({ ...input, problems });
    problems = problemsInRecap(recap, input, noted.promised);
    if (problems.length === 0) return recap;
  }
  return null;
}
