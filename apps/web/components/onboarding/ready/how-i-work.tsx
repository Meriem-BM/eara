'use client';

import { type ReactNode, useState } from 'react';
import type { AssistantView } from '@eara/core';
import { agreeHowEaraWorks } from '@web/app/onboarding/ready/actions.ts';
import { LANGUAGES, languageLabel } from '@web/common/constants/languages.ts';
import { briefingLabel, HOURS, readBriefingHour, zoneLabel } from '@web/common/utils/time.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

const CONTROL =
  'h-9 w-full min-w-0 rounded-lg bg-surface-2 px-3 text-[15px] shadow-[inset_0_0_0_1px_var(--color-track)] outline-none focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.4)]';

interface HowIWorkProps {
  workspaceId: string;
  assistant: AssistantView;
}

/** Three settings with a good default each. Most people only read them. */
export function HowIWork({ workspaceId, assistant }: HowIWorkProps) {
  const { state, pending, form } = useFormAction(agreeHowEaraWorks);
  const [language, setLanguage] = useState(assistant.languages[0] ?? 'en');
  const [briefingHour, setBriefingHour] = useState(String(assistant.briefingHour ?? 'none'));
  const [role, setRole] = useState(assistant.role);
  const hour = readBriefingHour(briefingHour);
  return (
    <form {...form}>
      <CompanyField id={workspaceId} />
      <input type="hidden" name="language" value={language} />
      <input type="hidden" name="briefingHour" value={briefingHour} />
      <input type="hidden" name="role" value={role} />
      <div className="divide-y divide-line rounded-[18px] bg-surface shadow-soft">
        <Setting label="Speaks" value={languageLabel(language)}>
          <select
            aria-label="Language"
            className={CONTROL}
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
          >
            {LANGUAGES.map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </Setting>
        <Setting
          label="Morning briefing"
          value={hour === null ? 'Off' : `${briefingLabel(hour)}, ${zoneLabel(assistant.timezone)}`}
        >
          <select
            aria-label="Briefing time"
            className={CONTROL}
            value={briefingHour}
            onChange={(event) => setBriefingHour(event.target.value)}
          >
            {[...HOURS, null].map((hour) => (
              <option key={hour} value={hour ?? 'none'}>
                {briefingLabel(hour)}
              </option>
            ))}
          </select>
        </Setting>
        <Setting label="Role" value={role}>
          <input
            aria-label="Role"
            className={CONTROL}
            maxLength={80}
            value={role}
            onChange={(event) => setRole(event.target.value)}
          />
        </Setting>
      </div>
      <div className="mt-6.5 grid justify-items-start gap-4">
        <FormError message={state.error} />
        <Button disabled={pending}>{pending ? 'Saving…' : 'Looks good'}</Button>
      </div>
    </form>
  );
}

interface SettingProps {
  label: string;
  value: string;
  /** Shown in the value's place while they change it. */
  children: ReactNode;
}

function Setting({ label, value, children }: SettingProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-14 items-center gap-3 px-4 py-2">
      <span className="flex-1">{label}</span>
      {open ? (
        <span className="w-40">{children}</span>
      ) : (
        <span className="truncate font-semibold">{value}</span>
      )}
      <button
        type="button"
        aria-label={open ? `Done with ${label}` : `Change ${label}`}
        onClick={() => setOpen(!open)}
        className="min-h-8 cursor-pointer text-[14px] text-muted hover:text-ink"
      >
        {open ? 'Done' : 'Change'}
      </button>
    </div>
  );
}
