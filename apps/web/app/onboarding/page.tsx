import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { needsHire } from '@web/common/utils/membership.ts';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { startSide } from '@web/components/onboarding/sides.ts';
import { StartForm } from '@web/components/onboarding/start/form.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { currentMembership } from '@web/data/membership.ts';
import { signedInName } from '@web/data/user.ts';

export const metadata: Metadata = { title: 'Your company' };

export default async function OnboardingPage() {
  const membership = await currentMembership();
  if (!(await needsHire(membership, getAssistant))) redirect('/home');
  return (
    <Screen
      side={startSide}
      step="Questions"
      title="Put Eara on your team"
      lead="Six questions, one link for your team, one meeting. That’s the whole setup."
    >
      <StartForm yourName={await signedInName()} />
    </Screen>
  );
}
