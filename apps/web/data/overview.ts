import { getAssistant, getInterview, getMemoryCounts } from './assistant.ts';
import { getMyChannels } from './channels.ts';
import { getRecentConversations } from './conversations.ts';
import { getMembers } from './team.ts';

export async function getOverview(workspaceId: string) {
  const assistantRequest = getAssistant(workspaceId);
  const [assistant, interview, members, channels, memory, conversations] = await Promise.all([
    assistantRequest,
    getInterview(workspaceId),
    getMembers(workspaceId),
    getMyChannels(workspaceId),
    assistantRequest.then(({ timezone }) => getMemoryCounts(workspaceId, timezone)),
    getRecentConversations(workspaceId),
  ]);
  return { assistant, interview, members, channels, memory, conversations };
}
