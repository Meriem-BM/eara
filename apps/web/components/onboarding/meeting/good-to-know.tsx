import { hourLabel } from '@web/common/utils/time.ts';
import type { FirstChannels } from '@web/data/first-channels.ts';

/** What to try first, and what to expect. */
export function GoodToKnow(props: FirstChannels) {
  const { assistant, isOwner, offered, member, firstQuestion, stillReading } = props;
  const { briefingHour } = assistant;
  const briefed = isOwner && briefingHour !== null && offered.includes('telegram');
  return (
    <div className="mt-3.5 grid gap-1 text-[13.5px] text-muted">
      {firstQuestion !== null && offered.length > 0 && <p>Try asking: “{firstQuestion}”</p>}
      {stillReading && <p>Eara is still reading your answers. Give it a minute first.</p>}
      {briefed && (
        <p>
          {member.telegram
            ? `Your ${hourLabel(briefingHour)} briefing arrives on Telegram.`
            : `Connect Telegram to get your ${hourLabel(briefingHour)} briefing there.`}
        </p>
      )}
    </div>
  );
}
