import type { ReactNode } from 'react';

export function Connected({ children = 'Connected' }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-mint-ink">
      <span className="size-1.75 rounded-full bg-current" />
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

export function Hint({ children }: { children: ReactNode }) {
  return <span className="text-[13px] text-faint">{children}</span>;
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="max-w-65 truncate rounded-[7px] bg-surface-2 px-2 py-1 font-mono text-[12.5px] text-ink-2">
      {children}
    </code>
  );
}
