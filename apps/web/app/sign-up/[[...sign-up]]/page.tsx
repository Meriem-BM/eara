import { SignUp } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { joinSide, startSide } from '@web/components/onboarding/sides.ts';

export const metadata: Metadata = { title: 'Sign up' };

interface SignUpPageProps {
  searchParams: Promise<{ redirect_url?: string | string[] }>;
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  // An invite link sends people here first, then takes them back to it.
  const { redirect_url: next } = await searchParams;
  const invited = typeof next === 'string' && next.includes('/join/');
  return invited ? (
    <Screen side={joinSide} title="Your team is on Eara" lead="Create your account, and you’re in.">
      <SignUp />
    </Screen>
  ) : (
    <Screen
      side={startSide}
      title="Meet Eara"
      lead="The AI teammate that remembers what your team decides, promises and changes."
    >
      <SignUp />
    </Screen>
  );
}
