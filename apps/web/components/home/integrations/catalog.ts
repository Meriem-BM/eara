import type { PluginId } from '@web/common/utils/plugins.ts';

// Every plugin and skill, built or not. To turn one on, give it an id and its actions in item.tsx.

export interface CatalogItem {
  /** Left out until it's built. */
  id?: PluginId;
  /** A file in public/logos, or null for a skill (drawn with a generic mark). */
  logo: string | null;
  name: string;
  detail: string;
}

export interface CatalogGroup {
  title: string;
  items: readonly CatalogItem[];
}

export const PLUGIN_GROUPS: readonly CatalogGroup[] = [
  {
    title: 'Popular',
    items: [
      {
        id: 'calendar',
        logo: 'googlecalendar',
        name: 'Google Calendar',
        detail: 'Your day, and booking meetings',
      },
      { id: 'github', logo: 'github', name: 'GitHub', detail: 'Issues, pull requests and code' },
      { logo: 'notion', name: 'Notion', detail: 'Search docs and wikis' },
      { logo: 'linear', name: 'Linear', detail: 'Issues, projects and cycles' },
      { logo: 'hubspot', name: 'HubSpot', detail: 'Contacts, deals and notes' },
    ],
  },
  {
    title: 'Docs, design and planning',
    items: [
      { logo: 'googledrive', name: 'Google Drive', detail: 'Docs, Sheets and Slides' },
      { logo: 'figma', name: 'Figma', detail: 'Designs and comments' },
      { logo: 'jira', name: 'Jira', detail: 'Tickets and sprints' },
    ],
  },
  {
    title: 'Customers and revenue',
    items: [
      { logo: 'intercom', name: 'Intercom', detail: 'Conversations with customers' },
      { logo: 'zendesk', name: 'Zendesk', detail: 'Support tickets' },
      { logo: 'stripe', name: 'Stripe', detail: 'Customers, invoices and payments' },
    ],
  },
];

/** Skills are written for each company. These are the first ones to offer. */
export const SKILL_GROUPS = (assistantName: string): readonly CatalogGroup[] => [
  {
    title: 'Suggested',
    items: [
      {
        logo: null,
        name: 'Standing instructions',
        detail: `How you like things done, e.g. "Copy Sam on pricing"`,
      },
      { logo: null, name: 'Meeting follow-ups', detail: 'Who owes what, sent after each meeting' },
      { logo: null, name: 'Weekly update', detail: "The week's decisions and changes, on Fridays" },
      { logo: null, name: 'Customer brief', detail: 'Everything about a customer before a call' },
    ],
  },
  {
    title: 'Created by you',
    items: [
      {
        logo: null,
        name: 'Your own skill',
        detail: `Teach ${assistantName} a task once, and it does it the same way each time`,
      },
    ],
  },
];
