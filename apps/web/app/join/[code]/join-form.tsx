'use client';

import { useActionState } from 'react';
import { Arrow, Button, Field, FormError, inputClass } from '../../../components/ui.tsx';
import { type JoinState, join } from './actions.ts';

export function JoinForm({ code, yourName }: { code: string; yourName: string }) {
  const [state, action, pending] = useActionState<JoinState, FormData>(join, { error: null });
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="code" value={code} />
      <Field label="Your name" hint="How your teammates and the assistant will know you.">
        <input
          name="yourName"
          required
          maxLength={120}
          defaultValue={yourName}
          className={inputClass}
        />
      </Field>
      <FormError message={state.error} />
      <div className="mt-2">
        <Button pending={pending}>
          {pending ? 'Joining…' : 'Join the team'}
          {pending ? null : <Arrow />}
        </Button>
      </div>
    </form>
  );
}
