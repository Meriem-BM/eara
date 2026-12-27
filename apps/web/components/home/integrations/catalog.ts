import type { PluginId } from '@web/common/utils/plugins.ts';

// The plugins that work. A new one also needs its actions in item.tsx.

export interface CatalogItem {
  id: PluginId;
  /** A file in public/logos. */
  logo: string;
  name: string;
  detail: string;
}

export const PLUGINS: readonly CatalogItem[] = [
  {
    id: 'calendar',
    logo: 'googlecalendar',
    name: 'Google Calendar',
    detail: 'Your day, and booking meetings',
  },
  { id: 'github', logo: 'github', name: 'GitHub', detail: 'Issues, pull requests and code' },
];
