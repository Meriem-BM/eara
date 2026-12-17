'use client';

import { useRef } from 'react';
import type { Memberships } from '@eara/core';
import { switchCompany } from '@web/app/actions/company.ts';

interface CompanySwitcherProps {
  companies: Memberships;
  currentId: string;
}

/** For people in more than one company. */
export function CompanySwitcher({ companies, currentId }: CompanySwitcherProps) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={switchCompany} className="lg:-mx-2.5 lg:mt-4">
      <select
        // A new company shown means the last choice was saved: start again from it.
        key={currentId}
        name="workspaceId"
        defaultValue={currentId}
        onChange={() => form.current?.requestSubmit()}
        aria-label="Company"
        className="input h-9! max-w-44 truncate rounded-[10px]! px-3! pr-9! text-[14px]! font-medium lg:max-w-full"
      >
        {companies.map(({ workspaceId, name }) => (
          <option key={workspaceId} value={workspaceId}>
            {name}
          </option>
        ))}
      </select>
    </form>
  );
}
