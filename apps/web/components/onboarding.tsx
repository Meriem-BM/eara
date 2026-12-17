import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './brand.tsx';
import { StartPanel } from './start-panel.tsx';

const stages = ['Assistant', 'Interview', 'Team', 'Telegram'];

function StepBar({ step }: { step: number }) {
  return (
    <div className="flex items-center">
      {/* The bars are the indicator; the count stays for screen readers. */}
      <span className="sr-only">
        Step {step} of {stages.length}
      </span>
      <div className="flex gap-1.5" aria-hidden="true">
        {stages.map((stage, index) => (
          <span
            key={stage}
            className={`h-1 w-6 rounded-full sm:w-[30px] ${index < step ? 'bg-ink' : 'bg-track'}`}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Every onboarding screen: the landing's promise on the left (wide screens only), the step on
 * the right. `fill` pins the right column to the viewport, for screens that scroll inside it.
 */
export function OnboardingFrame(props: { step?: number; fill?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[1.04fr_1fr]">
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:p-3.5">
        <StartPanel />
      </aside>
      <main className={`flex flex-col px-5 sm:px-10 ${props.fill ? 'h-dvh' : 'min-h-dvh'}`}>
        <header className="flex h-[76px] shrink-0 items-center justify-between">
          {/* The panel already shows the logo on wide screens. */}
          <Link href="/" aria-label="Eara" className="flex lg:invisible">
            <Logo />
          </Link>
          {props.step !== undefined && <StepBar step={props.step} />}
        </header>
        {props.children}
      </main>
    </div>
  );
}

export function Onboarding(props: {
  title: ReactNode;
  lead?: ReactNode;
  step?: number;
  eyebrow?: string;
  long?: boolean;
  children: ReactNode;
}) {
  return (
    <OnboardingFrame {...(props.step === undefined ? {} : { step: props.step })}>
      <section className="mx-auto flex w-full max-w-[440px] flex-1 animate-rise flex-col justify-center pt-4 pb-16 [overflow-wrap:anywhere]">
        {props.eyebrow && (
          <p className="mb-3 text-[13.5px] font-semibold text-faint">{props.eyebrow}</p>
        )}
        <h1
          className={`text-balance leading-[1.12] font-semibold tracking-[-0.035em] ${
            props.long ? 'text-[27px] sm:text-[31px]' : 'text-[34px] sm:text-[40px]'
          }`}
        >
          {props.title}
        </h1>
        {props.lead && (
          <p className="mt-3.5 text-pretty text-[16.5px] leading-normal text-muted">{props.lead}</p>
        )}
        <div className="mt-8">{props.children}</div>
      </section>
    </OnboardingFrame>
  );
}
