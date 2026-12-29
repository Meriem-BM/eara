const TILE = [
  'linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,0) 50%)',
  'linear-gradient(155deg, #3A3F4B 0%, #16181D 55%, #0B0C0F 100%)',
].join(', ');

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

/** The assistant's face, the same as on the landing page. */
export function Avatar({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14),0_4px_12px_-4px_rgba(0,0,0,0.5)]"
      style={{ width: size, height: size, backgroundImage: TILE }}
    >
      <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" className="size-full">
        <Rings color="#fff" />
      </svg>
    </span>
  );
}

/** Echo: two nested open rings. */
function Rings(props: { color: string }) {
  return (
    <g stroke={props.color} strokeWidth="8.5" strokeLinecap="round">
      <path d="M72.55 41.79A24 24 0 1 1 54.17 26.36" />
      <path d="M62.22 45.55A13 13 0 1 1 52.26 37.2" />
    </g>
  );
}
