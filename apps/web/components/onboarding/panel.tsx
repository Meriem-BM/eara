import Link from 'next/link';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { MailIcon, MeetingIcon } from '@web/components/icon-components/onboarding-icons.tsx';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';

const CHANNELS = [
  { label: 'WhatsApp', icon: <ServiceLogo name="whatsapp" size={16} /> },
  { label: 'Telegram', icon: <ServiceLogo name="telegram" size={16} /> },
  { label: 'Meetings', icon: <MeetingIcon /> },
  { label: 'Email', icon: <MailIcon /> },
];

const GLOW = [
  'radial-gradient(90% 70% at 18% 0%, rgba(84, 204, 142, 0.24), transparent 62%)',
  'radial-gradient(80% 60% at 100% 100%, rgba(110, 152, 255, 0.1), transparent 60%)',
  '#16231e',
].join(', ');

export function SidePanel() {
  return (
    <div
      className="flex h-full flex-col justify-between rounded-[28px] p-9 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
      style={{ background: GLOW }}
    >
      <Link href="/" aria-label="Eara" className="self-start">
        <Logo />
      </Link>
      <div>
        <p className="max-w-117.5 text-[36px] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
          Your team decides things everywhere.
          <span className="block text-ink/45">Your AI employee remembers all of it.</span>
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
