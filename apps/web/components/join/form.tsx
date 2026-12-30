'use client';

import { join } from '@web/app/join/[code]/actions.ts';
import { PrivateNote } from '@web/components/onboarding/private-note.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { TextField } from '@web/components/ui/text-field.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

export function JoinForm({ code, yourName }: { code: string; yourName: string }) {
  const { state, pending, form } = useFormAction(join);
  return (
    <form {...form}>
      <input type="hidden" name="code" value={code} />
      <TextField
        label="Your name"
        name="yourName"
        autoComplete="name"
        defaultValue={yourName}
        hint="Use the same name as in Google Meet, so Eara knows it's you in a call."
      />
      <PrivateNote>
        What you tell Eara in private stays with you. Your team’s owner can’t read it.
      </PrivateNote>
      <div className="mt-6.5 grid justify-items-start gap-4">
        <FormError message={state.error} />
        <Button disabled={pending}>{pending ? 'Joining…' : 'Join the team'}</Button>
      </div>
    </form>
  );
}
