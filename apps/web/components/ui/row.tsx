import type { ReactNode } from 'react';

/** A titled box of rows. */
export function Group({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-2.5 flex items-center gap-2 px-1">
        <h2 className="text-[13.5px] font-semibold text-ink-2">{title}</h2>
      </div>
      <div className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
        {children}
      </div>
    </section>
  );
}

interface RowProps {
  /** Lets a link elsewhere on the page jump to this row. */
  id?: string;
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** What you can do or see on the right. */
  children?: ReactNode;
}

export function Row({ id, icon, title, detail, children }: RowProps) {
  return (
    <div
      id={id}
      className="group flex min-h-14.5 scroll-mt-6 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap"
    >
      {icon && (
        <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-surface-2 text-ink-2">
          {icon}
        </span>
      )}
      <div className="min-w-36 flex-1 sm:min-w-0">
        <p className="font-semibold">{title}</p>
        {detail && <p className="text-[13px] text-muted">{detail}</p>}
      </div>
      {children && (
        <div className="flex max-w-full flex-wrap items-center gap-2 sm:shrink-0">{children}</div>
      )}
    </div>
  );
}
