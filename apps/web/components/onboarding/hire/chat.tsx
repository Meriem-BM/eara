'use client';

import { useState } from 'react';
import { Frame } from '@web/components/onboarding/frame.tsx';
import { useAnswers } from '@web/hooks/useAnswers.ts';
import { useScrollToEnd } from '@web/hooks/useScrollToEnd.ts';
import { useVoice } from '@web/hooks/useVoice.ts';
import type { Given } from './answers.ts';
import { Composer } from './composer.tsx';
import { Choices, Mine, ReadingAloud, Said } from './message.tsx';
import { answerLabel, questions } from './questions.ts';
import { Confirm } from './review/confirm.tsx';
import { VoiceBar } from './voice/voice-bar.tsx';

type Mode = 'type' | 'speak';

/** Hiring the assistant, as a conversation with it. */
export function HireChat({ yourName }: { yourName: string }) {
  const { answers, change, step, question, error, setError, ...chat } = useAnswers();
  const [mode, setMode] = useState<Mode>('type');
  const [draft, setDraft] = useState('');

  function answer(text: string, given: Given = 'typed'): boolean {
    const understood = chat.answer(text, given);
    if (understood) setDraft('');
    return understood;
  }
  const voice = useVoice({
    question,
    on: mode === 'speak',
    answer: (text) => answer(text, 'spoken'),
    onError: setError,
  });
  const end = useScrollToEnd(`${step} ${mode} ${error} ${voice.heard}`);

  function choose(value: string) {
    if (answer(value)) voice.setPaused(false);
  }

  function switchTo(next: Mode) {
    setError('');
    voice.setPaused(false);
    setMode(next);
  }

  function togglePause() {
    setError('');
    voice.setPaused(!voice.paused);
  }

  function startOver() {
    chat.startOver();
    setMode('type');
  }

  // Their own name, from sign-up, is the one choice the list of questions can't know.
  const signedUpAs = yourName ? [{ label: yourName, value: yourName }] : [];
  const choices = question?.field === 'yourName' ? signedUpAs : question?.choices;

  return (
    <Frame step={1} fill>
      <div className="mx-auto flex min-h-0 w-full max-w-140 flex-1 flex-col pb-6">
        <div className="min-h-0 flex-1 scrollbar-none overflow-y-auto mask-[linear-gradient(to_bottom,transparent,#000_48px)]">
          <div
            className="flex min-h-full flex-col justify-end gap-3.5 pt-12 pb-2"
            aria-live="polite"
          >
            <Said who="Eara">
              Hi, I’m Eara, your company’s new AI teammate. Before I start, I need five quick
              answers. Type them below, or use the mic to answer out loud.
            </Said>
            {questions.slice(0, step + 1).map(({ field, prompt }, index) => (
              <div key={field} className="grid gap-3.5">
                <Said>
                  {prompt}
                  {index === step && voice.phase === 'speaking' && <ReadingAloud />}
                </Said>
                {index < step && <Mine>{answerLabel(field, answers[field])}</Mine>}
              </div>
            ))}
            {choices && <Choices choices={choices} choose={choose} />}
            {!question && <Confirm answers={answers} change={change} startOver={startOver} />}
            <div ref={end} />
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-center text-[13.5px] text-rose-ink">
            {error}
          </p>
        )}
        {question && mode === 'type' && (
          <Composer
            question={question}
            draft={draft}
            setDraft={setDraft}
            send={() => answer(draft)}
            speak={voice.available ? () => switchTo('speak') : null}
          />
        )}
        {question && mode === 'speak' && (
          <VoiceBar
            phase={voice.phase}
            heard={voice.heard}
            paused={voice.paused}
            togglePause={togglePause}
            type={() => switchTo('type')}
          />
        )}
        {question && (
          <p className="mt-2.5 text-center text-[12.5px] text-faint">
            Question {step + 1} of {questions.length}
            {mode === 'speak' && ' · Voice works in English'}
          </p>
        )}
      </div>
    </Frame>
  );
}
