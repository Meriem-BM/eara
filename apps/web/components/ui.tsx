import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './brand.tsx';

/** A single-column screen, for pages outside onboarding (home). */
export function Screen(props: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-7">
      <header className="mb-14">
        <Link href="/" aria-label="Eara" className="inline-flex rounded-lg">
          <Logo />
        </Link>
      </header>
      <div className="animate-rise">
        <h1 className="text-[34px] leading-[1.08] font-semibold text-ink">{props.title}</h1>
        {props.lead === undefined ? null : (
          <p className="mt-3 text-[17px] text-muted">{props.lead}</p>
        )}
        <div className="mt-8">{props.children}</div>
      </div>
    </main>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="card p-6">{children}</section>;
}

export function Button(props: { children: ReactNode; pending?: boolean }) {
  return (
    <button type="submit" className="btn btn-ink" disabled={props.pending === true}>
      {props.children}
    </button>
  );
}

export function LinkButton(props: {
  href: string;
  children: ReactNode;
  variant?: 'ink' | 'white' | 'quiet';
}) {
  return (
    <Link href={props.href} className={`btn btn-${props.variant ?? 'ink'}`}>
      {props.children}
    </Link>
  );
}

export function Field(props: { label: string; hint?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as a child
    <label className="block">
      <span className="mb-[7px] block text-[13.5px] font-semibold text-ink-2">{props.label}</span>
      {props.children}
      {props.hint === undefined ? null : (
        <span className="mt-1.5 block text-[13px] text-faint">{props.hint}</span>
      )}
    </label>
  );
}

export const inputClass = 'input';

export function FormError({ message }: { message: string | null }) {
  return message === null ? null : (
    <p
      role="alert"
      className="animate-msg-in rounded-2xl bg-rose px-4 py-3 text-[14.5px] text-rose-ink"
    >
      {message}
    </p>
  );
}

/** The arrow on a main button. */
export function Arrow() {
  return (
    <svg viewBox="0 0 20 20" className="size-[18px]" aria-hidden="true">
      <path
        d="M4 10h11m-4-4.5L15.5 10 11 14.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
