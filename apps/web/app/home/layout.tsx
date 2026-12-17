import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { needsHire } from '@web/common/utils/onboarding.ts';
import { Sidebar } from '@web/components/home/sidebar.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';

export default async function HomeLayout({ children }: { children: ReactNode }) {
  const membership = await requireMembership();
  const assistant = await getAssistant(membership.workspaceId);
  // A sign-up that failed half-way: finish hiring first.
  if (await needsHire(membership, () => assistant)) redirect('/onboarding');
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <Sidebar assistant={assistant} />
      <main className="mx-auto w-full max-w-250 px-5 pt-8 pb-16 sm:px-10 lg:pt-12">{children}</main>
    </div>
  );
}
