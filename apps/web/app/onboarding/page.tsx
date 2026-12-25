import { redirect } from 'next/navigation';
import { needsHire } from '@web/common/utils/membership.ts';
import { HireChat } from '@web/components/onboarding/hire/chat.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { currentMembership } from '@web/data/membership.ts';
import { signedInName } from '@web/data/user.ts';

export default async function OnboardingPage() {
  const membership = await currentMembership();
  if (!(await needsHire(membership, getAssistant))) redirect('/home');
  return <HireChat yourName={await signedInName()} />;
}
