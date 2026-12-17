import { CalendarStatus } from '@eara/core';
import { ApiError, api } from './api.ts';

/** The member's own calendar connection, or null when this server has no Google set up. */
export async function calendarStatus(workspaceId: string): Promise<CalendarStatus | null> {
  try {
    return await api(CalendarStatus, '/calendar', { workspaceId });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
