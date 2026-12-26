import type { CalendarStatus, ChannelSetup, GithubStatus } from '@eara/core';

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
  setup: Pick<ChannelSetup, PluginId>;
  /** Null when this server isn't set up for it. */
  calendar: CalendarStatus | null;
  github: GithubStatus | null;
}

/** Each plugin as this member has it. */
export function pluginsOf({ setup, calendar, github }: Accounts): Record<PluginId, Plugin> {
  return {
    calendar: calendar === null ? notSetUp(setup.calendar) : calendarPlugin(calendar),
    github: github === null ? notSetUp(setup.github) : githubPlugin(github),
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

const AVAILABLE: Plugin = { status: 'available', detail: null };
const DISCONNECTED: Plugin = { status: 'broken', detail: 'Disconnected. Add it again.' };

/** The owner of the server also sees which settings to add. */
const notSetUp = ({ missing }: ChannelSetup[PluginId]): Plugin => ({
  status: 'not_set_up',
  detail: missing.length === 0 ? null : `Add to .env: ${missing.join(', ')}`,
});
