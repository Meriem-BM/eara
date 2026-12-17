import type { AssistantView, Memberships } from '@eara/core';
import { Avatar } from '@web/components/icon-components/avatar.tsx';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { CompanySwitcher } from './company-switcher.tsx';
import { Menu } from './menu.tsx';

interface SidebarProps {
  assistant: AssistantView;
  companies: Memberships;
  currentId: string;
}

/** On the left of wide screens, along the top of narrow ones. */
export function Sidebar({ assistant, companies, currentId }: SidebarProps) {
  return (
    <aside className="sticky top-0 z-10 flex flex-col gap-3 bg-[#1a1d23] px-3 py-3 shadow-[inset_0_-1px_rgba(255,255,255,0.06)] lg:h-dvh lg:gap-0 lg:py-4.5 lg:shadow-[inset_-1px_0_rgba(255,255,255,0.06)]">
      <div className="flex items-center justify-between px-2.5 lg:block lg:pt-1 lg:pb-4.5">
        <Logo />
        {companies.length > 1 && <CompanySwitcher companies={companies} currentId={currentId} />}
      </div>
      <div className="mb-3.5 hidden items-center gap-2.5 rounded-xl bg-white/5 p-2.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] lg:flex">
        <Avatar size={30} />
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold">{assistant.name}</p>
          <p className="truncate text-[12.5px] text-muted">
            {assistant.role} · {assistant.company}
          </p>
        </div>
      </div>
      <Menu />
    </aside>
  );
}
