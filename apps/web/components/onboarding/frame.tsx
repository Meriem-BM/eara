import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { SidePanel } from './panel.tsx';
import { Progress } from './progress.tsx';

interface FrameProps {
  step?: number | undefined;
  /** As tall as the window, for screens that scroll inside it. */
  fill?: boolean;
  children: ReactNode;
}

/** Every screen before the dashboard: the promise on the left (wide screens), the step on the right. */
export function Frame({ step, fill, children }: FrameProps) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[1.04fr_1fr]">
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:p-3.5">
        <SidePanel />
      </aside>
      <main className={`flex flex-col px-5 sm:px-10 ${fill ? 'h-dvh' : 'min-h-dvh'}`}>
        <header className="flex h-19 shrink-0 items-center justify-between">
          {/* The panel already shows the logo on wide screens. */}
          <Link href="/" aria-label="Eara" className="flex lg:invisible">
            <Logo />
          </Link>
          {step !== undefined && <Progress step={step} />}
        </header>
        {children}
      </main>
    </div>
  );
}
