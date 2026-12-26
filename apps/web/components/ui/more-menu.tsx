'use client';

import { MoreHorizontal } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { useCloseOutside } from '@web/hooks/useCloseOutside.ts';

interface MoreMenuProps {
  /** What the ⋯ button is for, read by screen readers. */
  label: string;
  /** Opens upward, for a menu at the bottom of the screen. */
  up?: boolean;
  children: ReactNode;
}

/** A ⋯ button that opens a small menu. A click outside or Escape closes it. */
export function MoreMenu({ label, up = false, children }: MoreMenuProps) {
  const menu = useRef<HTMLDetailsElement>(null);
  useCloseOutside(menu);
  return (
    <details ref={menu} className="relative">
      <summary
        aria-label={label}
        className="grid size-8 cursor-pointer list-none place-items-center rounded-full text-muted hover:bg-white/6 [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal className="size-4.5" aria-hidden />
      </summary>
      <div
        className={`absolute right-0 z-20 w-52 rounded-xl bg-surface-2 p-1 shadow-[0_12px_30px_-10px_rgba(0,0,0,0.6),0_0_0_1px_var(--color-line)] ${
          up ? 'bottom-10' : 'top-10'
        }`}
      >
        {children}
      </div>
    </details>
  );
}

const ITEM =
  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[14px] hover:bg-white/6';

/** A row in a MoreMenu. `danger` is for actions that take something away. */
export function MenuItem({
  icon,
  danger = false,
  type = 'button',
  onClick,
  children,
}: {
  icon: ReactNode;
  danger?: boolean;
  type?: 'button' | 'submit';
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={`${ITEM} ${danger ? 'text-rose-ink' : 'text-ink-2'}`}
    >
      {icon}
      {children}
    </button>
  );
}

/** A row that opens another site, in a new tab. */
export function MenuLink({
  icon,
  href,
  children,
}: {
  icon: ReactNode;
  href: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={`${ITEM} text-ink-2`}>
      {icon}
      {children}
    </a>
  );
}
