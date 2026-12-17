import Image from 'next/image';
import type { ReactNode } from 'react';

// The dashboard's building blocks: a page title, titled groups of rows, and the rows.

export function PageTitle(props: { title: ReactNode; lead?: ReactNode }) {
  return (
    <header className="mb-2">
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em]">{props.title}</h1>
      {props.lead && <p className="mt-1 text-muted">{props.lead}</p>}
    </header>
  );
}

export function Group(props: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-2.5 flex items-center gap-2 px-1">
        <h2 className="text-[13.5px] font-semibold text-ink-2">{props.title}</h2>
        {props.aside && <div className="ml-auto">{props.aside}</div>}
      </div>
      <div className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
        {props.children}
      </div>
    </section>
  );
}

export function Row(props: {
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="group flex min-h-[58px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap">
      {props.icon && (
        <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-surface-2 text-ink-2">
          {props.icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{props.title}</p>
        {props.detail && <p className="text-[13px] text-muted">{props.detail}</p>}
      </div>
      {props.children && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{props.children}</div>
      )}
    </div>
  );
}

/** A brand's own logo, from public/logos. */
export function BrandLogo({ name, size = 17 }: { name: string; size?: number }) {
  return <Image src={`/logos/${name}.svg`} alt="" width={size} height={size} />;
}

export function Connected({ children = 'Connected' }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-mint-ink">
      <span className="size-[7px] rounded-full bg-current" />
      {children}
    </span>
  );
}

export function Soon() {
  return (
    <span className="rounded-full bg-sky-ink/12 px-2 py-0.5 text-[11.5px] font-bold text-sky-ink">
      Soon
    </span>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="max-w-[260px] truncate rounded-[7px] bg-surface-2 px-2 py-1 font-mono text-[12.5px] text-ink-2">
      {children}
    </code>
  );
}

/** The small round buttons in rows. */
export const rowButton = 'btn h-[34px] px-3.5 text-[13.5px]';
