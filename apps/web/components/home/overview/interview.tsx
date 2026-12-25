import type { InterviewStatus } from '@eara/core';
import { LinkButton } from '@web/components/ui/button.tsx';

interface InterviewBannerProps {
  interview: InterviewStatus;
  assistantName: string;
}

export function InterviewBanner({ interview, assistantName }: InterviewBannerProps) {
  const { step } = interview;
  const total = interview.questions.length;
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-surface bg-[radial-gradient(80%_120%_at_0%_0%,rgba(84,204,142,0.14),transparent_60%)] px-4.5 py-4 shadow-[0_0_0_1px_var(--color-line)]">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Finish the company interview</p>
        <p className="text-[13px] text-muted">
          {step} of {total} answered. The more {assistantName} knows, the better it helps everyone.
        </p>
        <div className="mt-2 h-1 w-55 max-w-full overflow-hidden rounded-full bg-track">
          <div className="h-full bg-ink" style={{ width: `${(step / total) * 100}%` }} />
        </div>
      </div>
      <LinkButton href="/onboarding/interview" size="small">
        Continue
      </LinkButton>
    </div>
  );
}
