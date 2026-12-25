'use client';

import { saveAnswer } from '@web/app/onboarding/interview/actions.ts';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { Button, LinkButton } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { useFormAction } from '@web/hooks/useFormAction.ts';

interface AnswerFormProps {
  workspaceId: string;
  assistantName: string;
  company: string;
  step: number;
  total: number;
  question: string;
  example: string | null;
}

export function AnswerForm(props: AnswerFormProps) {
  const { workspaceId, assistantName, company, step, total, question, example } = props;
  const { state, pending, form } = useFormAction(saveAnswer);
  return (
    <Screen
      step={2}
      eyebrow={`Question ${step + 1} of ${total}`}
      title={question}
      lead={example && <Example text={example} />}
      long
    >
      <form {...form} className="grid gap-4">
        <CompanyField id={workspaceId} />
        <input type="hidden" name="step" value={step} />
        <label className="block">
          <span className="sr-only">Your answer</span>
          <textarea
            name="text"
            required
            maxLength={4000}
            rows={6}
            // biome-ignore lint/a11y/noAutofocus: the answer box is the whole task of this screen
            autoFocus
            placeholder={`Tell ${assistantName}…`}
            className="input"
          />
        </label>
        <p className="-mt-1 text-[13.5px] text-faint">
          Shared with everyone at {company}, including people who join later.
        </p>
        <FormError message={state.error} />
        <div className="mt-1 flex items-center gap-1.5">
          <Button disabled={pending}>{pending ? 'Saving…' : 'Next'}</Button>
          <LinkButton href="/onboarding/team" variant="quiet">
            Skip for now
          </LinkButton>
        </div>
      </form>
    </Screen>
  );
}

function Example({ text }: { text: string }) {
  return (
    <span className="block text-[15px]">
      <span className="font-semibold text-ink-2">For example: </span>
      {text}
    </span>
  );
}
