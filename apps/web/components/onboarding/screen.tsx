import type { ReactNode } from 'react';
import { Frame } from './frame.tsx';

interface ScreenProps {
  title: string;
  lead?: ReactNode;
  step?: number | undefined;
  eyebrow?: string;
  /** A title long enough to need smaller type. */
  long?: boolean;
  children: ReactNode;
}

export function Screen({ title, lead, step, eyebrow, long, children }: ScreenProps) {
  const titleSize = long ? 'text-[27px] sm:text-[31px]' : 'text-[34px] sm:text-[40px]';
  return (
    <Frame step={step}>
      <section className="mx-auto flex w-full max-w-110 flex-1 animate-rise flex-col justify-center pt-4 pb-16 wrap-anywhere">
        {eyebrow && <p className="mb-3 text-[13.5px] font-semibold text-faint">{eyebrow}</p>}
        <h1
          className={`leading-[1.12] font-semibold tracking-[-0.035em] text-balance ${titleSize}`}
        >
          {title}
        </h1>
        {lead && (
          <p className="mt-3.5 text-[16.5px] leading-normal text-pretty text-muted">{lead}</p>
        )}
        <div className="mt-8">{children}</div>
      </section>
    </Frame>
  );
}
