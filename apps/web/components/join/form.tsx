'use client';

import { join } from '@web/app/join/[code]/actions.ts';
import { Arrow } from '@web/components/icon-components/icons.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

export function JoinForm({ code, yourName }: { code: string; yourName: string }) {
  const { state, pending, form } = useFormAction(join);
  return (
    <form {...form} className="grid gap-4">
      <input type="hidden" name="code" value={code} />
      <label className="block">
        <span className="mb-1.75 block text-[13.5px] font-semibold text-ink-2">Your name</span>
        <input name="yourName" required maxLength={120} defaultValue={yourName} className="input" />
        <span className="mt-1.5 block text-[13px] text-faint">
          How your teammates and the assistant will know you.
        </span>
      </label>
      <FormError message={state.error} />
      <div className="mt-2">
        <Button disabled={pending}>
          {pending ? 'Joining…' : 'Join the team'}
          {!pending && <Arrow />}
        </Button>
      </div>
    </form>
  );
}
