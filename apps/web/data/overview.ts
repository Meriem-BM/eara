import { getAssistant, getInterview } from './assistant.ts';
import { getCalendar, getMyChannels } from './channels.ts';
import { getMemoryCounts } from './memory.ts';
import { getMembers } from './team.ts';

export async function getOverview(workspaceId: string) {
  const assistantRequest = getAssistant(workspaceId);
  const [assistant, interview, members, channels, calendar, memory] = await Promise.all([
    assistantRequest,
    getInterview(workspaceId),
    getMembers(workspaceId),
    getMyChannels(workspaceId),
    getCalendar(workspaceId),
    assistantRequest.then(({ timezone }) => getMemoryCounts(workspaceId, timezone)),
  ]);
  return { assistant, interview, members, channels, calendar, memory };
}
