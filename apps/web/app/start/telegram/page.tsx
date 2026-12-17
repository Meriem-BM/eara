import { AssistantView } from '@eara/core';
import { Onboarding } from '../../../components/onboarding.tsx';
import { Card, LinkButton } from '../../../components/ui.tsx';
import { api } from '../../../lib/api.ts';
import { requireMembership } from '../../../lib/membership.ts';
import { telegramLink } from '../../../lib/telegram.ts';

const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

export default async function Telegram() {
  const { workspaceId, role } = await requireMembership();
  const [assistant, link] = await Promise.all([
    api(AssistantView, '/assistant', { workspaceId }),
    telegramLink(workspaceId),
  ]);
  return (
    <Onboarding
      {...(role === 'owner' ? { step: 4 } : {})}
      title={`Talk to ${assistant.name} on Telegram`}
      lead={`Ask it anything about your work, any time.${
        assistant.briefingHour === null
          ? ''
          : ` Your ${hour(assistant.briefingHour)} briefing arrives there too.`
      }`}
    >
      {link === null ? (
        <Card>
          <p className="text-muted">Telegram isn't set up on this server yet.</p>
        </Card>
      ) : (
        <>
          <a href={link.url} target="_blank" rel="noreferrer" className="btn btn-telegram">
            <TelegramIcon />
            Open Telegram
          </a>
          <p className="mt-3 text-[13.5px] text-faint">
            The link works for 15 minutes; this page makes a new one.
          </p>
        </>
      )}
      <div className="mt-9">
        <LinkButton href="/home" variant="white">
          Done, take me home
        </LinkButton>
      </div>
    </Onboarding>
  );
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[19px]" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.4 4.3 2.9 11.4c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.4.8.8.8s.6-.2.9-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.3-1.6zM8.6 14.1l9.1-5.7c.4-.3.8-.1.5.2l-7.6 6.9-.3 3.2-1.7-4.6z"
      />
    </svg>
  );
}
