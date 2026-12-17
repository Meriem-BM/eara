'use client';

import { useActionState, useState } from 'react';
import { CopyButton } from '../../../components/dashboard/copy-button.tsx';
import { Code, rowButton } from '../../../components/dashboard/parts.tsx';
import { type ActionState, joinMeeting, newForwardingAddress } from '../actions.ts';

const idle: ActionState = { error: null, done: null };
const field = 'input h-[34px]! rounded-full! px-3.5! text-[13.5px]!';

/** Paste a meeting link and the assistant joins now. */
export function JoinMeeting() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(joinMeeting, idle);
  if (!open) {
    return (
      <button type="button" className={`${rowButton} btn-line`} onClick={() => setOpen(true)}>
        Paste a link
      </button>
    );
  }
  return (
    <form action={action} className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <input
        name="meetingUrl"
        type="url"
        required
        placeholder="https://meet.google.com/…"
        aria-label="Meeting link"
        className={`${field} w-[220px]`}
        // biome-ignore lint/a11y/noAutofocus: opened on purpose by the click before
        autoFocus
      />
      <input
        name="title"
        required
        maxLength={200}
        placeholder="Name, e.g. Pricing sync"
        aria-label="Meeting name"
        className={`${field} w-[180px]`}
      />
      <button type="submit" className={`${rowButton} btn-ink`} disabled={pending}>
        {pending ? 'Sending…' : 'Send'}
      </button>
      {state.error && <p className="w-full text-[13px] text-rose-ink">{state.error}</p>}
      {state.done && <p className="w-full text-[13px] text-mint-ink">{state.done}</p>}
    </form>
  );
}

/** Makes a forwarding address and shows it, once. */
export function ForwardingAddress({ has }: { has: boolean }) {
  const [state, action, pending] = useActionState(newForwardingAddress, idle);
  if (state.done) {
    return (
      <>
        <Code>{state.done}</Code>
        <CopyButton text={state.done} />
      </>
    );
  }
  return (
    <form action={action} className="flex items-center gap-2">
      {state.error && <span className="text-[13px] text-rose-ink">{state.error}</span>}
      <button
        type="submit"
        className={`${rowButton} ${has ? 'btn-line' : 'btn-ink'}`}
        disabled={pending}
      >
        {pending ? 'Making…' : has ? 'New address' : 'Get my address'}
      </button>
    </form>
  );
}
