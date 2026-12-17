import { SignIn } from '@clerk/nextjs';
import { Screen } from '@web/components/onboarding/screen.tsx';

export default function SignInPage() {
  return (
    <Screen title="Welcome back" lead="Sign in to your team on Eara.">
      <SignIn />
    </Screen>
  );
}
