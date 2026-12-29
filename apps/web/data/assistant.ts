import { cache } from 'react';
import { AssistantView, InterviewStatus, RecordCounts } from '@eara/core';
import { api } from '@web/lib/api.ts';

/** Asked once per page, by the layout and the page itself. */
export const getAssistant = cache(
  (workspaceId: string): Promise<AssistantView> =>
    api(AssistantView, '/assistant', { workspaceId }),
);

export const getInterview = (workspaceId: string): Promise<InterviewStatus> =>
  api(InterviewStatus, '/interview', { workspaceId });

/** Promises are late by the day in this time zone. */
export function getMemoryCounts(workspaceId: string, timeZone: string): Promise<RecordCounts> {
  // en-CA writes a date as YYYY-MM-DD.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  return api(RecordCounts, `/records/counts?today=${today}`, { workspaceId });
}
