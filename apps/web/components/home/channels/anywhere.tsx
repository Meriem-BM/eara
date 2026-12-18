import type { ReactNode } from 'react';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';

interface AnywhereProps {
  assistantName: string;
  /** Which of the chat apps this person can already ask it from. */
  connected: { slack: boolean; discord: boolean; telegram: boolean };
}

const APPS = [
  { id: 'slack', label: 'Slack' },
  { id: 'discord', label: 'Discord' },
  { id: 'telegram', label: 'Telegram' },
] as const;

/** The top of the Channels page: the assistant is reachable from the chat apps people use. */
export function Anywhere({ assistantName, connected }: AnywhereProps) {
  return (
    <section className="mt-6 flex flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_0_0_1px_var(--color-line)] sm:flex-row">
      <ChatPreview assistantName={assistantName} />
      <div className="flex flex-1 flex-col justify-center gap-1 px-5 py-5 sm:px-6">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{assistantName}, anywhere</h2>
        <p className="max-w-110 text-[14px] text-muted">
          Ask {assistantName} from Slack, Discord or Telegram: on your phone, or where your team
          already talks.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {APPS.map(({ id, label }) => (
            <a key={id} href={`#${id}`} className="btn btn-white h-8.5 gap-2 px-3.5 text-[13.5px]">
              <ServiceLogo name={id} size={15} />
              {label}
              {connected[id] && (
                <>
                  <span className="size-1.75 rounded-full bg-mint-ink" aria-hidden />
                  <span className="sr-only">connected</span>
                </>
              )}
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

/** A made-up exchange in a team chat: someone asks the assistant, it gets to work. */
function ChatPreview({ assistantName }: { assistantName: string }) {
  return (
    <div
      aria-hidden
      className="flex shrink-0 items-center justify-center bg-surface-2 bg-[radial-gradient(120%_90%_at_10%_0%,var(--color-sky)_0%,transparent_60%),radial-gradient(110%_90%_at_100%_100%,var(--color-mint)_0%,transparent_55%)] px-6 py-6 sm:w-72"
    >
      <div className="w-full max-w-60 rounded-xl bg-surface p-3 shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6),0_0_0_1px_var(--color-line)]">
        <Message who="Sam" initial="S" tone="bg-rose text-rose-ink">
          <span className="rounded bg-sky-ink/15 px-0.5 text-sky-ink">@{assistantName}</span> I'm
          away from my laptop. What did we promise Acme on pricing?
        </Message>
        <Message
          who={assistantName}
          initial={assistantName.slice(0, 1).toUpperCase()}
          tone="bg-sky text-sky-ink"
          app
        >
          <span className="text-faint">Checking the Acme thread…</span>
        </Message>
      </div>
    </div>
  );
}

function Message({
  who,
  initial,
  tone,
  app = false,
  children,
}: {
  who: string;
  initial: string;
  tone: string;
  app?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-2 py-1.5">
      <span
        className={`grid size-6 shrink-0 place-items-center rounded-md text-[11px] font-bold ${tone}`}
      >
        {initial}
      </span>
      <div className="min-w-0 text-[11.5px] leading-snug">
        <p className="flex items-center gap-1.5">
          <span className="font-semibold text-ink">{who}</span>
          {app && (
            <span className="rounded bg-surface-2 px-1 text-[9px] font-bold text-muted">APP</span>
          )}
          <span className="text-[10px] text-faint">9:41 AM</span>
        </p>
        <p className="text-ink-2">{children}</p>
      </div>
    </div>
  );
}
