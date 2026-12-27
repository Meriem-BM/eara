import type { ReactNode } from 'react';
import { Character, type CharacterName } from './character.tsx';

interface EmptyProps {
  character: CharacterName;
  title: string;
  text: string;
  children?: ReactNode;
}

/** What a page shows before it has anything to show. */
export function Empty({ character, title, text, children }: EmptyProps) {
  return (
    <div className="mt-7 grid justify-items-center rounded-2xl bg-surface px-6 py-14 text-center shadow-[0_0_0_1px_var(--color-line)]">
      <Character name={character} size={64} />
      <h2 className="mt-5 font-display text-[23px] leading-tight font-medium">{title}</h2>
      <p className="mt-2 max-w-95 text-[15px] text-muted">{text}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
