'use client';

import Link from 'next/link';
import { askToJoin } from '@web/app/join/[code]/actions.ts';
import { signInPath } from '@web/common/utils/invitation.ts';
import { Button } from '@web/components/ui/button.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { Connected } from '@web/components/ui/status.tsx';
import { TextField } from '@web/components/ui/text-field.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

/** From the team's shared link: they give their email, and Eara sends them a way in. */
export function AskToJoin({ code }: { code: string }) {
  const { state, pending, form } = useFormAction(askToJoin);
  return (
    <form {...form} className="mt-8">
      <input type="hidden" name="code" value={code} />
      <TextField
        label="Your email"
        name="email"
        type="email"
        autoComplete="email"
        maxLength={254}
      />
      <div className="mt-5 grid justify-items-start gap-4">
        <FormError message={state.error} />
        {state.done && (
          <p role="status" className="text-[13.5px]">
            <Connected>{state.done}</Connected>
          </p>
        )}
        <Button disabled={pending}>{pending ? 'Sending…' : 'Email me my invitation'}</Button>
        <p className="text-[13.5px] text-muted">
          Already use Eara?{' '}
          <Link href={signInPath(code)} className="font-semibold text-ink">
            Sign in
          </Link>
        </p>
      </div>
    </form>
  );
}
