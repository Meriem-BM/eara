import { type SubmitEvent, startTransition, useActionState } from 'react';
import { type FormState, IDLE } from '@web/common/utils/form.ts';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/**
 * Sends a form to its action and keeps what was typed. React empties a form after every
 * action, a failed one too, unless we send it ourselves.
 */
export function useFormAction(action: Action) {
  const [state, send, pending] = useActionState(action, IDLE);

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => send(form));
  }

  return { state, pending, form: { action: send, onSubmit } };
}
