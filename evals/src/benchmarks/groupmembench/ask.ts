import { clearAgentRuns } from '../../common/setup/database/agent-runs.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { personIn, scopeIn } from '../../common/utils/people.ts';
import type { GroupQuestion } from '../schemas/groupmembench.ts';
import type { GroupWorkspace } from '../types/groupmembench.ts';

/** One question, asked by the person the benchmark names, who has asked nothing before. */
export async function askInGroup(
  wiring: Pick<EvalWiring, 'ask' | 'clock' | 'adminUrl'>,
  workspace: GroupWorkspace,
  { question, asking_user_id: asker }: Pick<GroupQuestion, 'question' | 'asking_user_id'>,
): Promise<{ answer: string; abstained: boolean }> {
  wiring.clock.set(workspace.askAt);
  await clearAgentRuns(wiring.adminUrl, workspace.id);
  const scope = scopeIn(workspace.id, personIn(workspace, asker));
  const { answer, abstained } = await wiring.ask(scope, { question });
  return { answer, abstained };
}
