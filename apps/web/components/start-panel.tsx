import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './brand.tsx';

const channels: { label: string; icon: ReactNode }[] = [
  { label: 'WhatsApp', icon: <Image src="/logos/whatsapp.svg" alt="" width={16} height={16} /> },
  { label: 'Telegram', icon: <Image src="/logos/telegram.svg" alt="" width={16} height={16} /> },
  {
    label: 'Meetings',
    icon: (
      <svg viewBox="0 0 24 24" className="size-4" fill="none" aria-hidden="true">
        <path
          d="M15 10l5-3v10l-5-3M3 7h12v10H3z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    label: 'Email',
    icon: (
      <svg viewBox="0 0 24 24" className="size-4" fill="none" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
        <path d="m4 7 8 6 8-6" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    ),
  },
];

// The landing's promise, quietly: what the product does and where. It never changes during
// the conversation, so nothing on it repeats what the founder types.
const glow = [
  'radial-gradient(90% 70% at 18% 0%, rgba(84, 204, 142, 0.24), transparent 62%)',
  'radial-gradient(80% 60% at 100% 100%, rgba(110, 152, 255, 0.1), transparent 60%)',
  '#16231e',
].join(', ');

export function StartPanel() {
  return (
    <div
      className="flex h-full flex-col justify-between rounded-[28px] p-9 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
      style={{ background: glow }}
    >
      <Link href="/" aria-label="Eara" className="self-start">
        <Logo />
      </Link>
      <div>
        <p className="max-w-[470px] text-balance text-[36px] leading-[1.12] font-semibold tracking-[-0.03em]">
          Your team decides things everywhere.
          <span className="block text-ink/45">Your AI employee remembers all of it.</span>
        </p>
        <p className="mt-7 text-[13px] font-semibold text-faint">
          Works where your team already talks
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {channels.map((channel) => (
            <li
              key={channel.label}
              className="inline-flex h-[34px] items-center gap-2 rounded-full bg-white/5 px-3.5 text-[13.5px] font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
            >
              {channel.icon}
              {channel.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
