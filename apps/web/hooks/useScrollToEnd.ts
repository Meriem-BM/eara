import { useEffect, useRef } from 'react';

/** Keeps the newest message in view whenever what's shown changes. */
export function useScrollToEnd(shown: string) {
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls because what's shown changed, without reading it
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [shown]);
  return end;
}
