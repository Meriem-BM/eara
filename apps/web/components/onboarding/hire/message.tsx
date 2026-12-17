import type { ReactNode } from 'react';
import { Avatar } from '@web/components/icon-components/avatar.tsx';
import { SpeakerIcon } from '@web/components/icon-components/hire-icons.tsx';
import type { Choice } from './questions.ts';

/** The assistant: plain text beside its face, like a colleague, not a bubble. */
export function Said({ who, children }: { who?: string; children: ReactNode }) {
  return (
    <div className="flex animate-msg-in items-start gap-3">
      <Avatar size={32} />
      <div className="max-w-115 pt-1 text-[16px] leading-[1.55]">
        {who && <span className="block text-[13px] font-semibold text-faint">{who}</span>}
        {children}
      </div>
    </div>
  );
}

export function ReadingAloud() {
  return (
    <span className="mt-1 flex items-center gap-1.5 text-[12.5px] text-faint">
      <SpeakerIcon /> Reading aloud
    </span>
  );
}

export function Mine({ children }: { children: ReactNode }) {
  return (
    <div className="flex animate-msg-in justify-end">
      <p className="max-w-85 rounded-[18px] rounded-br-md bg-[#2e3442] px-4 py-2.5 text-[15.5px] leading-snug">
        {children}
      </p>
    </div>
  );
}

interface ChoicesProps {
  choices: readonly Choice[];
  choose(value: string): void;
}

export function Choices({ choices, choose }: ChoicesProps) {
  if (choices.length === 0) return null;
  return (
    <div className="ml-11 flex animate-msg-in flex-wrap gap-2">
      {choices.map(({ label, value }) => (
        <button
          key={value}
          type="button"
          onClick={() => choose(value)}
          className="rounded-full px-3.5 py-2 text-[14px] font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16)] transition hover:bg-white/6 hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)]"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
