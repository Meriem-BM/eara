import type { Memberships } from '@eara/core';
import { CompanySwitcher } from './company-switcher.tsx';
import { Menu, type MenuCounts } from './menu.tsx';
import { You } from './you.tsx';

interface SidebarProps {
  companies: Memberships;
  currentId: string;
  counts: MenuCounts;
  you: { name: string; role: 'owner' | 'admin' | 'member' };
}

/** On the left of wide screens, along the top of narrow ones (the menu only). */
export function Sidebar({ companies, currentId, counts, you }: SidebarProps) {
  return (
    <aside className="sticky top-0 z-10 flex flex-col gap-3 bg-[#1a1d23] px-3 py-3 shadow-[inset_0_-1px_rgba(255,255,255,0.06)] lg:h-dvh lg:gap-0 lg:py-4.5 lg:shadow-[inset_-1px_0_rgba(255,255,255,0.06)]">
      <div className="lg:pb-3">
        <CompanySwitcher companies={companies} currentId={currentId} />
      </div>
      <Menu counts={counts} />
      <div className="mt-auto hidden lg:block">
        <You name={you.name} role={you.role} />
      </div>
    </aside>
  );
}
