import { useEffect, useRef, useState } from 'react';
import type { Question } from '@web/components/onboarding/hire/questions.ts';
import { ask, type Phase, supported } from '@web/components/onboarding/hire/voice/speech.ts';

interface VoiceOptions {
  question: Question | undefined;
  on: boolean;
  answer(text: string): boolean;
  onError(message: string): void;
}

/** Reads each question aloud and listens for its answer, until paused. */
export function useVoice({ question, on, answer, onError }: VoiceOptions) {
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [heard, setHeard] = useState('');
  const [paused, setPaused] = useState(false);

  // A spoken turn outlives a render, so it must answer through the latest one.
  const latest = useRef({ answer, onError });
  latest.current = { answer, onError };

  // Only the browser knows, so not before the first render.
  useEffect(() => setAvailable(supported()), []);

  const listening = on && !paused;
  useEffect(() => {
    if (!listening || question === undefined) return;
    setHeard('');
    const stop = ask({
      prompt: question.prompt,
      phase: setPhase,
      preview: setHeard,
      answer: (text) => {
        setPhase(null);
        if (!latest.current.answer(text)) setPaused(true);
      },
      fail: (message) => {
        setPhase(null);
        latest.current.onError(message);
        setPaused(true);
      },
    });
    return () => {
      stop();
      setPhase(null);
    };
  }, [listening, question]);

  useEffect(() => {
    const pauseWhenHidden = () => document.hidden && setPaused(true);
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden);
  }, []);

  return { available, phase, heard, paused, setPaused };
}
