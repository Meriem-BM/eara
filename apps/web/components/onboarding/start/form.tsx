'use client';

import { hire } from '@web/app/onboarding/actions.ts';
import { languageFor } from '@web/common/constants/languages.ts';
import type { FormState } from '@web/common/utils/form.ts';
import { Button } from '@web/components/ui/button.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { TextField } from '@web/components/ui/text-field.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

/** Only the browser knows where the founder is and which language they read. */
function hireFromHere(state: FormState, form: FormData): Promise<FormState> {
  form.set('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone);
  form.set('language', languageFor(navigator.language));
  return hire(state, form);
}

export function StartForm({ yourName }: { yourName: string }) {
  const { state, pending, form } = useFormAction(hireFromHere);
  return (
    <form {...form} className="grid gap-4">
      <TextField
        label="Your name"
        name="yourName"
        autoComplete="name"
        defaultValue={yourName}
        hint="Use the same name as in Google Meet, so Eara knows it's you in a call."
      />
      <TextField label="Company" name="companyName" autoComplete="organization" />
      <FormError message={state.error} />
      <div className="mt-2.5">
        <Button disabled={pending}>{pending ? 'Setting up…' : 'Start the questions'}</Button>
        <p className="mt-3.5 text-[13.5px] text-muted">
          You can stop any time and pick it up later.
        </p>
      </div>
    </form>
  );
}
