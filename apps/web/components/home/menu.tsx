'use client';

import {
  Activity,
  Blocks,
  Bot,
  LayoutDashboard,
  type LucideIcon,
  MessageCircle,
  Settings,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface Item {
  href: string;
  label: string;
  icon: LucideIcon;
  soon?: boolean;
}

/** A number shown beside an item, by its href. */
export type MenuCounts = Partial<Record<string, number>>;

const GROUPS: readonly { label: string | null; items: readonly Item[] }[] = [
  {
    label: null,
    items: [
      { href: '/home', label: 'Overview', icon: LayoutDashboard },
      { href: '/home/activity', label: 'Activity', icon: Activity },
    ],
  },
  {
    label: 'Connect',
    items: [
      { href: '/home/channels', label: 'Channels', icon: MessageCircle },
      { href: '/home/agents', label: 'Personal agents', icon: Bot, soon: true },
      { href: '/home/integrations', label: 'Integrations', icon: Blocks, soon: true },
      { href: '/home/team', label: 'Team', icon: Users },
    ],
  },
  {
    label: 'Assistant',
    items: [{ href: '/home/settings', label: 'Settings', icon: Settings }],
  },
];

export function Menu({ counts = {} }: { counts?: MenuCounts }) {
  const path = usePathname();
  const isCurrent = (href: string) => (href === '/home' ? path === href : path.startsWith(href));
  return (
    <nav className="flex scrollbar-none gap-1 overflow-x-auto lg:flex-col lg:gap-0.5 lg:overflow-visible">
      {GROUPS.map(({ label, items }) => (
        <div key={items[0]?.href} className="flex gap-1 lg:flex-col lg:gap-0.5">
          {label && (
            <p className="hidden px-2.5 pt-4 pb-1.5 text-[12px] font-semibold text-faint lg:block">
              {label}
            </p>
          )}
          {items.map((item) => (
            <MenuLink
              key={item.href}
              item={item}
              current={isCurrent(item.href)}
              count={counts[item.href]}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}

function MenuLink({
  item,
  current,
  count,
}: {
  item: Item;
  current: boolean;
  count?: number | undefined;
}) {
  const { href, label, icon: Icon, soon } = item;
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={`flex shrink-0 items-center gap-2.5 rounded-[9px] px-2.5 py-1.75 text-[14.5px] font-medium transition-colors ${
        current ? 'bg-white/8 text-ink' : 'text-ink-2 hover:bg-white/4'
      }`}
    >
      <Icon
        className={`size-4.5 shrink-0 ${current ? 'text-ink' : 'text-muted'}`}
        strokeWidth={1.9}
        aria-hidden="true"
      />
      {label}
      {count !== undefined && (
        <span className="ml-auto hidden text-[13px] font-medium text-faint tabular-nums lg:inline">
          {count}
        </span>
      )}
      {soon && (
        <span className="ml-auto hidden rounded-full bg-sky-ink/12 px-1.5 py-0.5 text-[10.5px] font-bold text-sky-ink lg:inline">
          SOON
        </span>
      )}
    </Link>
  );
}
