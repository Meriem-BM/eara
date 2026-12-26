'use client';

import { Search } from 'lucide-react';
import { useState } from 'react';
import type { Plugin, PluginId } from '@web/common/utils/plugins.ts';
import type { CatalogGroup } from './catalog.ts';
import { Item } from './item.tsx';

type Tab = 'plugins' | 'skills';

interface BrowserProps {
  workspaceId: string;
  plugins: readonly CatalogGroup[];
  skills: readonly CatalogGroup[];
  /** The plugins that work, as this member has them. */
  added: Record<PluginId, Plugin>;
}

/** Plugins and skills, by group, with a search over both names and descriptions. */
export function IntegrationsBrowser({ workspaceId, plugins, skills, added }: BrowserProps) {
  const [tab, setTab] = useState<Tab>('plugins');
  const [query, setQuery] = useState('');
  const groups = matching(tab === 'plugins' ? plugins : skills, query);

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1" role="tablist">
          <TabButton current={tab === 'plugins'} onClick={() => setTab('plugins')}>
            Plugins
          </TabButton>
          <TabButton current={tab === 'skills'} onClick={() => setTab('skills')}>
            Skills
          </TabButton>
        </div>
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search {tab}</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${tab}`}
            className="input h-10 rounded-full pl-10 text-[14.5px]"
          />
        </label>
      </div>
      <p className="mt-3 text-[13px] text-faint">
        {tab === 'plugins'
          ? 'What you add is only for you. More plugins are coming soon.'
          : 'Skills are coming soon.'}
      </p>

      {groups.length === 0 ? (
        <p className="mt-10 text-muted">Nothing matches "{query}".</p>
      ) : (
        groups.map((group) => (
          <section key={group.title} className="mt-8">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{group.title}</h2>
            <ul className="mt-3 grid gap-x-10 gap-y-1 sm:grid-cols-2">
              {group.items.map((item) => (
                <Item
                  key={item.name}
                  item={item}
                  plugin={item.id && added[item.id]}
                  workspaceId={workspaceId}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function TabButton({
  current,
  onClick,
  children,
}: {
  current: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={current}
      onClick={onClick}
      className={`rounded-full px-4 py-1.75 text-[14px] font-medium transition-colors ${
        current ? 'bg-white/8 text-ink' : 'text-muted hover:text-ink-2'
      }`}
    >
      {children}
    </button>
  );
}

/** The groups, keeping only the items whose name or description has the query. */
function matching(groups: readonly CatalogGroup[], query: string): CatalogGroup[] {
  const words = query.trim().toLowerCase();
  if (words === '') return [...groups];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        `${item.name} ${item.detail}`.toLowerCase().includes(words),
      ),
    }))
    .filter((group) => group.items.length > 0);
}
