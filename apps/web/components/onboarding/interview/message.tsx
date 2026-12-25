import type { ReactNode } from 'react';
import { Avatar } from '@web/components/icon-components/logo.tsx';

/** Eara: plain text beside its face, like a colleague, not a bubble. */
export function Said({ children }: { children: ReactNode }) {
  return (
    <div className="flex animate-msg-in gap-3">
      <Avatar size={32} />
      <h1 className="pt-1 text-[16px] leading-[1.55] font-semibold tracking-normal">{children}</h1>
    </div>
  );
}

/** The question before, and what they said. */
export function Earlier({ question, answer }: { question: string; answer: string }) {
  return (
    <div className="grid gap-4 opacity-60">
      <div className="flex gap-3">
        <Avatar size={32} />
        <p className="pt-1 text-[16px] leading-[1.55]">{question}</p>
      </div>
      <p className="line-clamp-4 max-w-[85%] justify-self-end rounded-[18px] rounded-br-[5px] bg-surface-2 px-4 py-2.75 text-[15.5px] leading-snug whitespace-pre-line">
        {answer}
      </p>
    </div>
  );
}
