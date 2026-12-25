import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { JoinForm } from '@web/components/join/form.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { joinSide } from '@web/components/onboarding/sides.ts';
import { signedInName } from '@web/data/user.ts';

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { userId } = await auth();
  // Sign up (or in) first, then back here.
  if (userId === null) redirect(`/sign-up?redirect_url=${encodeURIComponent(`/join/${code}`)}`);
  return (
    <Screen
      side={joinSide}
      title="Your team is on Eara"
      lead="Eara remembers what you decide together, and shows where each answer came from."
    >
      <JoinForm code={code} yourName={await signedInName()} />
    </Screen>
  );
}
