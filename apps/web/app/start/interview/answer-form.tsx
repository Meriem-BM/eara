'use client';

import { useActionState } from 'react';
import { Onboarding } from '../../../components/onboarding.tsx';
import { Button, FormError, inputClass, LinkButton } from '../../../components/ui.tsx';
import { type AnswerState, answer } from './actions.ts';

export function AnswerForm(props: {
  assistantName: string;
  company: string;
  step: number;
  total: number;
  question: string;
  example: string | null;
}) {
  const [state, action, pending] = useActionState<AnswerState, FormData>(answer, { error: null });
  return (
    <Onboarding
      step={2}
      eyebrow={`Question ${props.step + 1} of ${props.total}`}
      title={props.question}
      lead={
        props.example && (
          <span className="block text-[15px]">
            <span className="font-semibold text-ink-2">For example: </span>
            {props.example}
          </span>
        )
      }
      long
    >
      {/* Keyed by step, so the box empties for each new question. */}
      <form key={props.step} action={action} className="grid gap-4">
        <input type="hidden" name="step" value={props.step} />
        <label className="block">
          <span className="sr-only">Your answer</span>
          <textarea
            name="text"
            required
            maxLength={4000}
            rows={6}
            // biome-ignore lint/a11y/noAutofocus: the answer box is the whole task of this screen
            autoFocus
            placeholder={`Tell ${props.assistantName}…`}
            className={inputClass}
          />
        </label>
        <p className="-mt-1 text-[13.5px] text-faint">
          Shared with everyone at {props.company}, including people who join later.
        </p>
        <FormError message={state.error} />
        <div className="mt-1 flex items-center gap-1.5">
          <Button pending={pending}>{pending ? 'Saving…' : 'Next'}</Button>
          <LinkButton href="/start/team" variant="quiet">
            Skip for now
          </LinkButton>
        </div>
      </form>
    </Onboarding>
  );
}
