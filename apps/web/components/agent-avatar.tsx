import { INNER, OUTER } from './brand.tsx';

/**
 * The assistant's face, wherever it appears: the hire chat, the dashboard. The Echo rings in white on a
 * round dark tile, the same face as on the landing page; the faint rim keeps it apart from the dark canvas.
 */
export function AgentAvatar({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14),0_4px_12px_-4px_rgba(0,0,0,0.5)]"
      style={{
        width: size,
        height: size,
        backgroundImage:
          'linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,0) 50%), linear-gradient(155deg, #3A3F4B 0%, #16181D 55%, #0B0C0F 100%)',
      }}
    >
      <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" className="size-full">
        <g stroke="#fff" strokeWidth="8.5" strokeLinecap="round">
          <path d={OUTER} />
          <path d={INNER} />
        </g>
      </svg>
    </span>
  );
}
