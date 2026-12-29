import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { HowIWork } from '@web/components/onboarding/ready/how-i-work.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { readySide } from '@web/components/onboarding/sides.ts';
import { getAssistant, getInterview } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'Ready' };

/** How Eara will work until told otherwise. */
export default async function ReadyPage() {
  const { workspaceId } = await requireMembership();
  const [interview, assistant] = await Promise.all([
    getInterview(workspaceId),
    getAssistant(workspaceId),
  ]);
  const { step, questions, canAnswer } = interview;
  if (!canAnswer || step < questions.length) redirect('/onboarding/interview');
  return (
    <Screen
      side={readySide}
      step="Questions"
      title="I know where to start"
      lead={`${questions.length} answers remembered. This is how I’ll work, unless you’d like something else.`}
    >
      <HowIWork workspaceId={workspaceId} assistant={assistant} />
    </Screen>
  );
}
