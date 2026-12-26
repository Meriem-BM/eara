import { CalendarStatus, GithubStatus } from '@eara/core';
import { api } from '@web/lib/api.ts';
import { orNull } from '@web/lib/errors.ts';

/** The member's own calendar. Null when this server has no Google set up. */
export const getCalendar = (workspaceId: string): Promise<CalendarStatus | null> =>
  orNull(api(CalendarStatus, '/calendar', { workspaceId }));

/** The member's own GitHub. Null when this server has no GitHub set up. */
export const getGithub = (workspaceId: string): Promise<GithubStatus | null> =>
  orNull(api(GithubStatus, '/github', { workspaceId }));
