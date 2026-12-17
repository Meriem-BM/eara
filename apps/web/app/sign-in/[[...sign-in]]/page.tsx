import { SignIn } from '@clerk/nextjs';
import { Onboarding } from '../../../components/onboarding.tsx';

export default function SignInPage() {
  return (
    <Onboarding title="Welcome back" lead="Sign in to your team on Eara.">
      <SignIn />
    </Onboarding>
  );
}
