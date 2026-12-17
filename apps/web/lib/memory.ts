import { RecordCounts } from '@eara/core';
import { api } from './api.ts';

/** What the assistant is keeping for the signed-in person, as counts; late by that timezone's day. */
export function memoryCounts(workspaceId: string, timeZone: string): Promise<RecordCounts> {
  // en-CA writes a date as YYYY-MM-DD.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  return api(RecordCounts, `/records/counts?today=${today}`, { workspaceId });
}
