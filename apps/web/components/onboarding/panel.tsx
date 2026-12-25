import Image from 'next/image';
import Link from 'next/link';
import { MailIcon, MeetingIcon } from '@web/components/icon-components/icons.tsx';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import type { Side } from './sides.ts';

const CHANNELS = [
  { label: 'Slack', icon: <ServiceLogo name="slack" size={16} /> },
  { label: 'Telegram', icon: <ServiceLogo name="telegram" size={16} /> },
  { label: 'Discord', icon: <ServiceLogo name="discord" size={16} /> },
  { label: 'Meetings', icon: <MeetingIcon /> },
  { label: 'Email', icon: <MailIcon /> },
];

/** A colour of light for each step, over a dark shade of it. */
const TONES: Record<Side['tone'], { light: string; dark: string }> = {
  violet: { light: 'rgba(140, 118, 255, 0.26)', dark: '#1d1b2e' },
  green: { light: 'rgba(84, 204, 142, 0.24)', dark: '#16231e' },
  amber: { light: 'rgba(255, 160, 92, 0.22)', dark: '#261d18' },
  blue: { light: 'rgba(96, 156, 255, 0.24)', dark: '#182133' },
};

const glow = (tone: Side['tone']) =>
  [
    `radial-gradient(90% 70% at 18% 0%, ${TONES[tone].light}, transparent 62%)`,
    'radial-gradient(80% 60% at 100% 100%, rgba(110, 152, 255, 0.1), transparent 60%)',
    TONES[tone].dark,
  ].join(', ');

/** On a computer, the left half. */
export function SidePanel({ tone, character, thought, promise, rest }: Side) {
  return (
    <div
      className="flex h-full flex-col justify-between rounded-[28px] p-9 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
      style={{ background: glow(tone) }}
    >
      <Link href="/" aria-label="Eara" className="self-start rounded-lg">
        <Logo />
      </Link>
      <div>
        <div className="mb-8 flex items-start gap-1.5">
          <Image src={`/jobs/${character}.png`} alt="" width={76} height={76} className="mt-5" />
          <Thought key={thought} text={thought} />
        </div>
        <p className="max-w-117.5 text-[36px] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
          {promise}
          <span className="block text-ink/45">{rest}</span>
        </p>
        <p className="mt-7 text-[13px] font-semibold text-faint">
          Works where your team already talks
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {CHANNELS.map(({ label, icon }) => (
            <li
              key={label}
              className="inline-flex h-8.5 items-center gap-2 rounded-full bg-white/5 px-3.5 text-[13.5px] font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
            >
              {icon}
              {label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** A thought bubble, with its two small dots towards the character. */
function Thought({ text }: { text: string }) {
  return (
    <div className="relative animate-msg-in pl-3.5">
      <p className="max-w-80 rounded-[20px] bg-white/9 px-4 py-2.5 text-[15px] leading-snug wrap-anywhere">
        {text}
      </p>
      <span className="absolute -bottom-2 left-3.5 size-2.5 rounded-full bg-white/9" />
      <span className="absolute -bottom-4 left-1.5 size-1.5 rounded-full bg-white/9" />
    </div>
  );
}

/** On a phone, a line above the step. */
export function SideStrip({ tone, character, thought }: Side) {
  return (
    <div
      className="flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[14px] lg:hidden"
      style={{ background: glow(tone) }}
    >
      <Image src={`/jobs/${character}.png`} alt="" width={30} height={30} />
      <span className="min-w-0 wrap-anywhere">{thought}</span>
    </div>
  );
}
