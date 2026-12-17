import { auth, currentUser } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { Onboarding } from '../../../components/onboarding.tsx';
import { JoinForm } from './join-form.tsx';

export default async function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { userId } = await auth();
  // Signed out: sign up (or in) first, then back here.
  if (userId === null) redirect(`/sign-up?redirect_url=${encodeURIComponent(`/join/${code}`)}`);
  const user = await currentUser();
  const yourName = [user?.firstName, user?.lastName].filter(Boolean).join(' ');
  return (
    <Onboarding
      title="Join your team on Eara"
      lead="Your team's AI employee remembers what you decide together, and answers your questions on Telegram."
    >
      <JoinForm code={code} yourName={yourName} />
    </Onboarding>
  );
}
