import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { JoinForm } from '@web/components/join/form.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { signedInName } from '@web/data/user.ts';

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { userId } = await auth();
  // Sign up (or in) first, then back here.
  if (userId === null) redirect(`/sign-up?redirect_url=${encodeURIComponent(`/join/${code}`)}`);
  return (
    <Screen
      title="Join your team on Eara"
      lead="Your team's AI employee remembers what you decide together, and answers your questions where you already work."
    >
      <JoinForm code={code} yourName={await signedInName()} />
    </Screen>
  );
}
