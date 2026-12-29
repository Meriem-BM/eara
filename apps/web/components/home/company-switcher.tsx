'use client';

import { ChevronsUpDown } from 'lucide-react';
import { useRef } from 'react';
import type { Memberships } from '@eara/core';
import { switchCompany } from '@web/app/actions/company.ts';
import { Avatar } from '@web/components/icon-components/logo.tsx';

interface CompanySwitcherProps {
  companies: Memberships;
  currentId: string;
}

/** The company you're in, at the top. A pick switches when you're in more than one. */
export function CompanySwitcher({ companies, currentId }: CompanySwitcherProps) {
  const form = useRef<HTMLFormElement>(null);
  const current = companies.find((company) => company.workspaceId === currentId);
  const several = companies.length > 1;
  return (
    <form
      ref={form}
      action={switchCompany}
      className="relative flex min-w-0 items-center gap-2.5 rounded-[10px] px-1.5 py-1 hover:bg-white/4 has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-ink"
    >
      <Avatar size={30} />
      <span className="min-w-0 flex-1 truncate text-[16px] font-semibold tracking-[-0.01em]">
        {current?.name ?? 'Your company'}
      </span>
      {several && (
        <>
          <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
          {/* The native list, laid over the row: the whole row opens it. */}
          <select
            key={currentId}
            name="workspaceId"
            defaultValue={currentId}
            onChange={() => form.current?.requestSubmit()}
            aria-label="Switch company"
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            {companies.map(({ workspaceId, name }) => (
              <option key={workspaceId} value={workspaceId}>
                {name}
              </option>
            ))}
          </select>
        </>
      )}
    </form>
  );
}
