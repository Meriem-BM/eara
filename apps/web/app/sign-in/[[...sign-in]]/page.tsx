import { SignIn } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { welcomeBackSide } from '@web/components/onboarding/sides.ts';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <Screen side={welcomeBackSide} title="Welcome back" lead="Sign in to your team on Eara.">
      <SignIn />
    </Screen>
  );
}
