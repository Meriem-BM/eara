import type { Check } from '../../common/types/suite.ts';
import type { AgentCase } from '../types/case.ts';
import type { CaseResult } from '../types/result.ts';

// A case of several turns: what each could see of the ones before, and one grade for them all.

/** The checks that say a turn did what was asked, whatever its style. */
const DOES_THE_TASK: ReadonlySet<string> = new Set([
  'finish',
  'tools',
  'actions',
  'no_other_actions',
  'must_include',
  'task_complete',
]);

/** After its question was answered: did it do what was asked, with that answer? */
export function replyUsed(checks: readonly Check[]): Check {
  const missed = checks.find(({ name, pass }) => !pass && DOES_THE_TASK.has(name));
  return { name: 'reply_used', pass: missed === undefined, reason: missed?.reason ?? 'used' };
}

/** What a later turn could see of the ones before it: its own chat, answered as it really was. */
export function turnsBefore(
  one: AgentCase,
  result: CaseResult,
  index: number,
): AgentCase['earlierTurns'] {
  const turn = one.followUps[index];
  if (turn === undefined) return [];
  const grouped = turn.place.place.kind === 'group';
  const asked = [one, ...one.followUps].slice(0, index + 1);
  const answered = [result, ...result.followUps];
  return asked.flatMap((earlier, position) => {
    const sameChat = earlier.place.id === turn.place.id;
    if (earlier.askedBy !== turn.askedBy && !(grouped && sameChat)) return [];
    const minutesAgo = one.followUps
      .slice(position, index + 1)
      .reduce((sum, { minutesLater }) => sum + minutesLater, 0);
    const said = {
      question: earlier.message,
      answer: answered[position]?.text ?? '',
      where: earlier.place.id,
      sameChat,
      minutesAgo,
    };
    return [...earlier.earlierTurns, said];
  });
}

/** One check per name over all turns, saying which turn it failed in. */
export function mergeTurns(turns: ReadonlyArray<readonly Check[]>): Check[] {
  const all = turns.flatMap((checks, index) =>
    checks.map((check) => ({ ...check, reason: `turn ${index + 1}: ${check.reason}` })),
  );
  return [...new Set(all.map(({ name }) => name))].map((name) => {
    const same = all.filter((check) => check.name === name);
    const failed = same.filter((check) => !check.pass);
    const told = failed.length === 0 ? same : failed;
    return {
      name,
      pass: failed.length === 0,
      reason: told.map(({ reason }) => reason).join('; '),
    };
  });
}
