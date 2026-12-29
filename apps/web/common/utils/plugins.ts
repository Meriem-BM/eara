import type { CalendarStatus, GithubStatus } from '@eara/core';

/** The plugins that work today. */
export type PluginId = 'calendar' | 'github';

export interface Plugin {
  /** `broken`: connected once, and has to be added again. */
  status: 'not_set_up' | 'available' | 'connected' | 'broken';
  /** Shown instead of what the plugin does, when there is something to know. */
  detail: string | null;
  /** Where to change what Eara may see. */
  settings?: { label: string; url: string };
}

interface Accounts {
  /** Null when this server isn't set up for it. */
  calendar: CalendarStatus | null;
  github: GithubStatus | null;
}

const NOT_SET_UP: Plugin = { status: 'not_set_up', detail: null };

const AVAILABLE: Plugin = { status: 'available', detail: null };

const DISCONNECTED: Plugin = { status: 'broken', detail: 'Disconnected. Add it again.' };

/** Each plugin as this member has it. */
export function pluginsOf({ calendar, github }: Accounts): Record<PluginId, Plugin> {
  return {
    calendar: calendar === null ? NOT_SET_UP : calendarPlugin(calendar),
    github: github === null ? NOT_SET_UP : githubPlugin(github),
  };
}

function calendarPlugin({ google }: CalendarStatus): Plugin {
  switch (google?.status) {
    case undefined:
      return AVAILABLE;
    case 'active':
      return { status: 'connected', detail: google.email };
    case 'read_only':
      return { status: 'broken', detail: 'Can’t book meetings yet. Add it again.' };
    case 'revoked':
      return DISCONNECTED;
  }
}

function githubPlugin({ github, repositoriesUrl }: GithubStatus): Plugin {
  if (github === null) return AVAILABLE;
  if (github.status === 'revoked') return DISCONNECTED;
  return {
    status: 'connected',
    detail: github.account,
    settings: { label: 'Choose repositories', url: repositoriesUrl },
  };
}
