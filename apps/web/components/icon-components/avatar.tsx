import { Rings } from './rings.tsx';

const TILE = [
  'linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,0) 50%)',
  'linear-gradient(155deg, #3A3F4B 0%, #16181D 55%, #0B0C0F 100%)',
].join(', ');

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
