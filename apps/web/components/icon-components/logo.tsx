import { Rings } from './rings.tsx';

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <svg viewBox="20 20 60 60" fill="none" aria-hidden="true" className="size-7">
        <Rings color="currentColor" />
      </svg>
      <span className="text-[26px] leading-none font-medium tracking-[-0.035em]">eara</span>
    </span>
  );
}
