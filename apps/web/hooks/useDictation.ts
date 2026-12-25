import { useEffect, useRef, useState } from 'react';
import { canDictate, dictate } from '@web/common/utils/speech.ts';

/** Answering out loud, in a browser that can listen. */
export function useDictation(language: string) {
  const [available, setAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const stopNow = useRef<(() => void) | null>(null);
  const stop = () => stopNow.current?.();

  // Only the browser knows, so not before the first render.
  useEffect(() => setAvailable(canDictate()), []);

  // Never left on behind another tab, or after the page is gone.
  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.hidden) stopNow.current?.();
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', stopWhenHidden);
      stopNow.current?.();
    };
  }, []);

  function start(heard: (text: string) => void) {
    setProblem(null);
    setListening(true);
    stopNow.current = dictate({
      language,
      heard,
      ended: (reason) => {
        setListening(false);
        setProblem(reason);
      },
    });
  }

  return { available, listening, problem, start, stop };
}
