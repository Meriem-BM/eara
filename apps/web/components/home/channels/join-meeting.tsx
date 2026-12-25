'use client';

import { useEffect, useRef, useState } from 'react';
import { joinMeeting } from '@web/app/home/channels/actions.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

const INPUT = 'input h-8.5! rounded-full! px-3.5! text-[13.5px]!';

/** Sends the assistant into a meeting now, from its link. */
export function JoinMeeting({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false);
  const { state, pending, form } = useFormAction(joinMeeting);
  const fields = useRef<HTMLFormElement>(null);

  // Ready for the next meeting once this one is on its way.
  useEffect(() => {
    if (state.done) fields.current?.reset();
  }, [state]);

  if (!open) {
    return (
      <Button type="button" size="small" variant="line" onClick={() => setOpen(true)}>
        Paste a link
      </Button>
    );
  }
  return (
    <form ref={fields} {...form} className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <CompanyField id={workspaceId} />
      <input
        name="meetingUrl"
        type="url"
        required
        placeholder="https://meet.google.com/…"
        aria-label="Meeting link"
        className={`${INPUT} w-55`}
        // biome-ignore lint/a11y/noAutofocus: opened on purpose by the click before
        autoFocus
      />
      <input
        name="title"
        required
        maxLength={200}
        placeholder="Name, e.g. Pricing sync"
        aria-label="Meeting name"
        className={`${INPUT} w-45`}
      />
      <Button size="small" disabled={pending}>
        {pending ? 'Sending…' : 'Send'}
      </Button>
      {state.error && <p className="w-full text-[13px] text-rose-ink">{state.error}</p>}
      {state.done && <p className="w-full text-[13px] text-mint-ink">{state.done}</p>}
    </form>
  );
}
