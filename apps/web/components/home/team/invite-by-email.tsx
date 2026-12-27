'use client';

import { inviteByEmail } from '@web/app/home/team/actions.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { Connected } from '@web/components/ui/status.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

/** Eara writes to a teammate, with the link to join. */
export function InviteByEmail({ workspaceId }: { workspaceId: string }) {
  const { state, pending, form } = useFormAction(inviteByEmail);
  return (
    <form {...form} className="grid gap-3 px-4 py-3.5">
      <CompanyField id={workspaceId} />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="email"
          name="email"
          required
          maxLength={254}
          aria-label="Your teammate’s email"
          placeholder="teammate@company.com"
          className="input h-11 min-w-52 flex-1"
        />
        <Button disabled={pending}>{pending ? 'Sending…' : 'Send invite'}</Button>
      </div>
      <FormError message={state.error} />
      {state.done && (
        <p role="status" className="text-[13.5px]">
          <Connected>{state.done}</Connected>
        </p>
      )}
    </form>
  );
}
