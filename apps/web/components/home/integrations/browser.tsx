'use client';

import { Plus, Search, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import type { CatalogGroup, CatalogItem } from './catalog.ts';

type Tab = 'plugins' | 'skills';

interface BrowserProps {
  plugins: readonly CatalogGroup[];
  skills: readonly CatalogGroup[];
}

/** Plugins and skills, by group, with a search over both names and descriptions. */
export function IntegrationsBrowser({ plugins, skills }: BrowserProps) {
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
      <p className="mt-3 text-[13px] text-faint">Adding {tab} is coming soon.</p>

      {groups.length === 0 ? (
        <p className="mt-10 text-muted">Nothing matches "{query}".</p>
      ) : (
        groups.map((group) => (
          <section key={group.title} className="mt-8">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{group.title}</h2>
            <ul className="mt-3 grid gap-x-10 gap-y-1 sm:grid-cols-2">
              {group.items.map((item) => (
                <Item key={item.name} item={item} />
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

function Item({ item }: { item: CatalogItem }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="grid size-9.5 shrink-0 place-items-center rounded-[10px] bg-surface shadow-[0_0_0_1px_var(--color-line)]">
        {item.logo === null ? (
          <Sparkles className="size-4.5 text-sky-ink" aria-hidden />
        ) : (
          <ServiceLogo name={item.logo} size={19} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{item.name}</p>
        <p className="truncate text-[13px] text-muted">{item.detail}</p>
      </div>
      <button
        type="button"
        disabled
        title="Coming soon"
        aria-label={`Add ${item.name} (coming soon)`}
        className="grid size-8 shrink-0 place-items-center rounded-full text-faint disabled:cursor-not-allowed"
      >
        <Plus className="size-4.5" aria-hidden />
      </button>
    </li>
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
