'use client';

import {
  Activity,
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

const groups: { label: string | null; items: Item[] }[] = [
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
      {
        href: '/home/agents',
        label: 'Personal agents',
        icon: Bot,
        soon: true,
      },
      { href: '/home/team', label: 'Team', icon: Users },
    ],
  },
  {
    label: 'Assistant',
    items: [{ href: '/home/settings', label: 'Settings', icon: Settings }],
  },
];

export function DashboardNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto [scrollbar-width:none] lg:flex-col lg:gap-0.5 lg:overflow-visible">
      {groups.map((group) => (
        <div key={group.label ?? 'main'} className="flex gap-1 lg:flex-col lg:gap-0.5">
          {group.label && (
            <p className="hidden px-2.5 pt-4 pb-1.5 text-[12px] font-semibold text-faint lg:block">
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
            const on = item.href === '/home' ? path === '/home' : path.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={on ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-[9px] px-2.5 py-[7px] text-[14.5px] font-medium transition-colors ${
                  on ? 'bg-white/8 text-ink' : 'text-ink-2 hover:bg-white/4'
                }`}
              >
                <Icon
                  className={`size-[18px] shrink-0 ${on ? 'text-ink' : 'text-muted'}`}
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                {item.label}
                {item.soon && (
                  <span className="ml-auto hidden rounded-full bg-sky-ink/12 px-1.5 py-0.5 text-[10.5px] font-bold text-sky-ink lg:inline">
                    SOON
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
