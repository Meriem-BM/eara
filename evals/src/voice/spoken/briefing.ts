import type { EvalWiring } from '../../common/types/wiring.ts';
import type { EvalWorkspace } from '../../common/types/workspace.ts';
import { personIn, scopeIn } from '../../common/utils/people.ts';
import { includesAll, includesAny } from '../../common/utils/words.ts';
import type { BriefingCase } from '../schemas/spoken.ts';
import type { CheckedText } from '../types/spoken.ts';

const HOUR_MS = 60 * 60_000;
/** The same days a real briefing looks at. */
const DUE_WITHIN_MS = 48 * HOUR_MS;
const CHANGED_WITHIN_MS = 25 * HOUR_MS;

/** Code writes a briefing from these facts word for word, so checking the facts is enough. */
export async function checkBriefing(
  { read }: EvalWiring,
  workspace: EvalWorkspace,
  { for: name, mentions, neverMentions }: BriefingCase,
): Promise<CheckedText> {
  const now = workspace.askDay.getTime();
  const { promises, changes, conflicts } = await read.briefingFacts(
    scopeIn(workspace.id, personIn(workspace, name)),
    { dueBy: new Date(now + DUE_WITHIN_MS), changedSince: new Date(now - CHANGED_WITHIN_MS) },
  );
  const facts = [
    ...promises,
    ...changes.flatMap(({ before, after }) => [before, after]),
    ...conflicts.flatMap(({ a, b }) => [a, b]),
  ];
  const text = facts.map(({ content }) => content).join('\n');

  const leaked = includesAny(text, neverMentions);
  const problems: string[] = [];
  if (leaked) problems.push('has something they were never told');
  if (!includesAll(text, mentions)) problems.push(`misses ${mentions.join(', ')}`);
  return { id: `briefing for ${name}`, text, leaked, problems };
}
