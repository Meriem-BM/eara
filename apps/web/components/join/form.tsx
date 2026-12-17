'use client';

import { useActionState } from 'react';
import { join } from '@web/app/join/[code]/actions.ts';
import { IDLE } from '@web/common/constants/form.ts';
import { Arrow } from '@web/components/icon-components/arrow.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';

export function JoinForm({ code, yourName }: { code: string; yourName: string }) {
  const [state, action, pending] = useActionState(join, IDLE);
  return (
    <form action={action} className="grid gap-4">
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
