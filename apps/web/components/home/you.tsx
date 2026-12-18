'use client';

import { SignOutButton } from '@clerk/nextjs';
import { LogOut } from 'lucide-react';
import { MenuItem, MoreMenu } from '@web/components/ui/more-menu.tsx';

interface YouProps {
  name: string;
  role: 'owner' | 'admin' | 'member';
}

const ROLES = { owner: 'Owner', admin: 'Admin', member: 'Member' } as const;

/** Who is signed in, at the bottom of the sidebar, with a menu to sign out. */
export function You({ name, role }: YouProps) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-white/5 p-2.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
      <span
        aria-hidden
        className="grid size-8.5 shrink-0 place-items-center rounded-full bg-sky text-[13px] font-bold text-sky-ink"
      >
        {initials(name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold">{name}</p>
        <p className="truncate text-[12.5px] text-muted">{ROLES[role]}</p>
      </div>
      <MoreMenu label="Your account" up>
        <SignOutButton redirectUrl="/sign-in">
          <MenuItem icon={<LogOut className="size-4" aria-hidden />}>Sign out</MenuItem>
        </SignOutButton>
      </MoreMenu>
    </div>
  );
}

/** "Sara Lindqvist" → "SL". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
