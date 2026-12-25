'use client';

import { useState } from 'react';
import { joinMeeting } from '@web/app/home/channels/actions.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

interface PasteLinkProps {
  workspaceId: string;
  /** From the start, when pasting a link is the only way in. */
  open: boolean;
}

/** Sends Eara into a meeting that's already on. */
export function PasteLink({ workspaceId, open: openAtFirst }: PasteLinkProps) {
  const [open, setOpen] = useState(openAtFirst);
  const { state, pending, form } = useFormAction(joinMeeting);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 cursor-pointer font-medium text-muted hover:text-ink"
      >
        In a meeting now? Paste its link
      </button>
    );
  }
  if (state.done) {
    return (
      <p role="status" className="mt-3.5 text-[14.5px] text-mint-ink">
        {state.done}
      </p>
    );
  }
  return (
    <form {...form} className="mt-3.5 grid gap-3">
      <CompanyField id={workspaceId} />
      <input type="hidden" name="title" value="First meeting with Eara" />
      <div className="flex gap-2">
        <input
          name="meetingUrl"
          type="url"
          required
          aria-label="Meeting link"
          placeholder="https://meet.google.com/…"
          className="input min-w-0 flex-1"
        />
        <Button disabled={pending}>{pending ? 'Sending…' : 'Send Eara'}</Button>
      </div>
      <FormError message={state.error} />
    </form>
  );
}
