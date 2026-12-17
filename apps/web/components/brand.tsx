export const OUTER = 'M72.55 41.79A24 24 0 1 1 54.17 26.36';
export const INNER = 'M62.22 45.55A13 13 0 1 1 52.26 37.2';

/** Echo: two nested open rings. Bare symbol, no tile. */
export function Mark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="20 20 60 60" fill="none" aria-hidden="true" className={className}>
      <g stroke="currentColor" strokeWidth="8.5" strokeLinecap="round">
        <path d={OUTER} />
        <path d={INNER} />
      </g>
    </svg>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <Mark className="size-[28px]" />
      <span className="text-[26px] leading-none font-medium tracking-[-0.035em]">eara</span>
    </span>
  );
}
