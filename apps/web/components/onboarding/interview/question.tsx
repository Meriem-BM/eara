'use client';

import { useState } from 'react';
import type { InterviewQuestion } from '@eara/core';
import { saveAnswer } from '@web/app/onboarding/interview/actions.ts';
import { LinkButton } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { FormError } from '@web/components/ui/form-error.tsx';
import { useDictation } from '@web/hooks/useDictation.ts';
import { useFormAction } from '@web/hooks/useFormAction.ts';
import { Composer } from './composer.tsx';
import { Earlier, Said } from './message.tsx';

interface QuestionProps {
  workspaceId: string;
  company: string;
  /** What Eara speaks, and so what it listens for. */
  language: string;
  questions: InterviewQuestion[];
  /** The one shown. */
  at: number;
  /** It was answered before: they came back to change it. */
  correcting: boolean;
}

export function Question(props: QuestionProps) {
  const { workspaceId, company, language, questions, at, correcting } = props;
  const current = questions[at];
  const before = questions[at - 1];
  const [draft, setDraft] = useState(current?.answer ?? '');
  const { state, pending, form } = useFormAction(saveAnswer);
  const voice = useDictation(language);
  if (current === undefined) return null;

  function startFrom(example: string) {
    voice.stop();
    setDraft(example);
  }

  return (
    <form {...form}>
      <CompanyField id={workspaceId} />
      <input type="hidden" name="step" value={at} />
      {correcting && <input type="hidden" name="correcting" value="yes" />}
      <div className="grid gap-4">
        {before?.answer && <Earlier question={before.question} answer={before.answer} />}
        <Said>{current.question}</Said>
        {!correcting && <Example text={current.example} choose={startFrom} />}
      </div>
      <Composer draft={draft} setDraft={setDraft} pending={pending} voice={voice} />
      {(state.error ?? voice.problem) && (
        <div className="mt-3">
          <FormError message={state.error ?? voice.problem} />
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-[13px] text-faint">
          Question {at + 1} of {questions.length}. Everyone at {company} can see these.
        </p>
        <div className="-mx-3.5 flex">
          {at > 0 && (
            <LinkButton href={`/onboarding/interview?question=${at}`} variant="quiet" size="small">
              Back
            </LinkButton>
          )}
          {correcting ? (
            <LinkButton href="/onboarding/interview" variant="quiet" size="small">
              Keep it as it is
            </LinkButton>
          ) : (
            <LinkButton href="/onboarding/team" variant="quiet" size="small">
              Finish later
            </LinkButton>
          )}
        </div>
      </div>
    </form>
  );
}

/** Goes into the answer box, to change before sending: it's someone else's company. */
function Example({ text, choose }: { text: string; choose(text: string): void }) {
  return (
    <button
      type="button"
      onClick={() => choose(text)}
      className="ml-11 animate-msg-in cursor-pointer rounded-2xl px-3.75 py-3 text-left text-[14.5px] leading-[1.45] text-muted shadow-[inset_0_0_0_1px_var(--color-track)] transition hover:bg-white/3"
    >
      <span className="mb-0.5 block text-[13px] font-semibold text-ink-2">
        For example (click to use it here)
      </span>
      {text}
    </button>
  );
}
