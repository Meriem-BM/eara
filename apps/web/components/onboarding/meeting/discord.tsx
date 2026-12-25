import { ExternalButton } from '@web/components/ui/button.tsx';
import { CopyField } from '@web/components/ui/copy.tsx';

/** Discord has no link that opens a chat, so they send Eara a code. */
export function StartInDiscord({ code, addUrl }: { code: string; addUrl: string }) {
  return (
    <div className="mt-2 grid animate-msg-in gap-3 rounded-2xl p-4 text-[14.5px] shadow-[inset_0_0_0_1px_var(--color-track)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>1. Add Eara to a server you’re in</span>
        <ExternalButton href={addUrl} size="small" variant="line">
          Add to a server
        </ExternalButton>
      </div>
      <p>2. Send Eara this in a direct message. It works for 15 minutes.</p>
      <CopyField text={`link ${code}`} />
    </div>
  );
}
