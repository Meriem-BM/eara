import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { SidePanel, SideStrip } from './panel.tsx';
import { Progress, type Step } from './progress.tsx';
import type { Side } from './sides.ts';

interface FrameProps {
  /** Null while the page loads. */
  side: Side | null;
  step?: Step | undefined;
  children: ReactNode;
}

/** Every screen before the dashboard: the promise on the left (wide screens), the step on the right. */
export function Frame({ side, step, children }: FrameProps) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[1.04fr_1fr]">
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:p-3.5">
        {side ? <SidePanel {...side} /> : <div className="h-full rounded-[28px] bg-surface/50" />}
      </aside>
      <main className="flex min-h-dvh min-w-0 flex-col px-5 sm:px-10">
        <header className="flex h-19 shrink-0 items-center justify-between">
          {/* The panel already shows the logo on wide screens. */}
          <Link href="/" aria-label="Eara" className="flex lg:invisible">
            <Logo />
          </Link>
          {step && <Progress step={step} />}
        </header>
        {side && <SideStrip {...side} />}
        <section className="mx-auto flex w-full max-w-110 flex-1 animate-rise flex-col justify-center pt-4 pb-16 wrap-anywhere">
          {children}
        </section>
      </main>
    </div>
  );
}
