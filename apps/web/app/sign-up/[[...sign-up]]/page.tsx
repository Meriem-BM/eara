import { SignUp } from '@clerk/nextjs';
import { Onboarding } from '../../../components/onboarding.tsx';

export default function SignUpPage() {
  return (
    <Onboarding
      title="Meet your AI assistant"
      lead="Create your account, then hire your AI employee. It keeps track of decisions, deadlines and follow-ups for your team."
    >
      <SignUp />
    </Onboarding>
  );
}
