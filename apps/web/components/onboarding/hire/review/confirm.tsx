import { useActionState } from 'react';
import { ASSISTANT_NAME } from '@web/common/constants/assistant.ts';
import { IDLE } from '@web/common/constants/form.ts';
import { Arrow } from '@web/components/icon-components/arrow.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { hire } from '../actions.ts';
import { Said } from '../message.tsx';
import type { Answers, Field } from '../questions.ts';
import { Summary } from './summary.tsx';

interface ConfirmProps {
  answers: Answers;
  change(field: Field, value: string): void;
  startOver(): void;
}

/** The last message: everything they said, to check before hiring. */
export function Confirm({ answers, change, startOver }: ConfirmProps) {
  const [state, action, pending] = useActionState(hire, IDLE);
  // Shown only after answering in the browser, which knows where the founder is.
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return (
    <>
      <Said>That’s everything. Check it over, and hire me when it looks right.</Said>
      <form action={action} className="ml-11">
        <Summary answers={answers} timezone={timeZone} change={change} />
        {Object.entries({ ...answers, assistantName: ASSISTANT_NAME, timezone: timeZone }).map(
          ([field, value]) => (
            <input key={field} type="hidden" name={field} value={value} />
          ),
        )}
        <FormError message={state.error} />
        <div className="mt-4 flex items-center gap-1.5">
          <Button disabled={pending}>
            {pending ? 'Setting up…' : `Hire ${ASSISTANT_NAME}`}
            {!pending && <Arrow />}
          </Button>
          <Button type="button" variant="quiet" disabled={pending} onClick={startOver}>
            Start over
          </Button>
        </div>
      </form>
    </>
  );
}
