import { hourLabel } from '@web/common/utils/time.ts';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { TelegramLink } from '@web/components/onboarding/telegram.tsx';
import { LinkButton } from '@web/components/ui/button.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { newTelegramLink } from '@web/data/channels.ts';
import { requireMembership } from '@web/data/membership.ts';

export default async function TelegramPage() {
  const { workspaceId, role } = await requireMembership();
  const [{ name, briefingHour }, link] = await Promise.all([
    getAssistant(workspaceId),
    newTelegramLink(workspaceId),
  ]);
  const briefing =
    briefingHour === null ? '' : ` Your ${hourLabel(briefingHour)} briefing arrives there too.`;
  return (
    <Screen
      // People who join through an invite see this screen alone, not as a step.
      step={role === 'owner' ? 4 : undefined}
      title={`Talk to ${name} on Telegram`}
      lead={`Ask it anything about your work, any time.${briefing}`}
    >
      <TelegramLink url={link?.url ?? null} />
      <div className="mt-9">
        <LinkButton href="/home" variant="white">
          Done, take me home
        </LinkButton>
      </div>
    </Screen>
  );
}
