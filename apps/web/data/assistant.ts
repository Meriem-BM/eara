import { AssistantView, InterviewStatus } from '@eara/core';
import { api } from '@web/lib/api.ts';

export const getAssistant = (workspaceId: string): Promise<AssistantView> =>
  api(AssistantView, '/assistant', { workspaceId });

export const getInterview = (workspaceId: string): Promise<InterviewStatus> =>
  api(InterviewStatus, '/interview', { workspaceId });
