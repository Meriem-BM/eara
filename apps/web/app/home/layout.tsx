import { AssistantView } from '@eara/core';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AgentAvatar } from '../../components/agent-avatar.tsx';
import { Logo } from '../../components/brand.tsx';
import { DashboardNav } from '../../components/dashboard/nav.tsx';
import { api } from '../../lib/api.ts';
import { requireMembership } from '../../lib/membership.ts';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { workspaceId, role } = await requireMembership();
  const assistant = await api(AssistantView, '/assistant', { workspaceId });
  // A sign-up that failed half-way: finish hiring first.
  if (role === 'owner' && !assistant.hired) redirect('/start');
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 z-10 flex flex-col gap-3 bg-[#1a1d23] px-3 py-3 shadow-[inset_0_-1px_rgba(255,255,255,0.06)] lg:h-dvh lg:gap-0 lg:py-[18px] lg:shadow-[inset_-1px_0_rgba(255,255,255,0.06)]">
        <div className="flex items-center justify-between px-2.5 lg:block lg:pt-1 lg:pb-[18px]">
          <Logo />
        </div>
        <div className="mb-3.5 hidden items-center gap-2.5 rounded-xl bg-white/5 p-2.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] lg:flex">
          <AgentAvatar size={30} />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold">{assistant.name}</p>
            <p className="truncate text-[12.5px] text-muted">
              {assistant.role} · {assistant.company}
            </p>
          </div>
        </div>
        <DashboardNav />
      </aside>
      <main className="mx-auto w-full max-w-[1000px] px-5 pt-8 pb-16 sm:px-10 lg:pt-12">
        {children}
      </main>
    </div>
  );
}
