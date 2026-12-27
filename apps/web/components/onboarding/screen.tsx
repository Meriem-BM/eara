import type { ReactNode } from 'react';
import { Frame } from './frame.tsx';
import type { Step } from './progress.tsx';
import type { Side } from './sides.ts';

interface ScreenProps {
  side: Side;
  step?: Step | undefined;
  title: string;
  lead: string;
  children: ReactNode;
}

/** A step with a title. */
export function Screen({ side, step, title, lead, children }: ScreenProps) {
  return (
    <Frame side={side} step={step}>
      <h1 className="font-display text-[30px] leading-[1.1] font-medium sm:text-[35px]">{title}</h1>
      <p className="mt-3 text-[16px] leading-normal text-muted">{lead}</p>
      <div className="mt-7">{children}</div>
    </Frame>
  );
}
