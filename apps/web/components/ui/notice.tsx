import type { ReactNode } from 'react';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { Crew } from './character.tsx';

interface NoticeProps {
  title: string;
  text: string;
  /** What they can do about it. */
  children: ReactNode;
}

/** A whole page that only has one thing to say: it failed, or doesn't exist. */
export function Notice({ title, text, children }: NoticeProps) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-110 flex-col px-5 py-8">
      <Logo />
      <div className="my-auto py-10">
        <Crew size={52} />
        <h1 className="mt-6 font-display text-[38px] leading-[1.08] font-medium">{title}</h1>
        <p className="mt-3.5 text-[16.5px] text-muted">{text}</p>
        <div className="mt-8">{children}</div>
      </div>
    </main>
  );
}
