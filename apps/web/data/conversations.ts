import { RecentConversations } from '@eara/core';
import { api } from '@web/lib/api.ts';

/** What this person last asked, on any channel. */
export const getRecentConversations = (workspaceId: string): Promise<RecentConversations> =>
  api(RecentConversations, '/conversations', { workspaceId });
