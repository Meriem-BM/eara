import { SignUp } from '@clerk/nextjs';
import { Screen } from '@web/components/onboarding/screen.tsx';

export default function SignUpPage() {
  return (
    <Screen
      title="Meet your AI assistant"
      lead="Create your account, then hire your AI employee. It keeps track of decisions, deadlines and follow-ups for your team."
    >
      <SignUp />
    </Screen>
  );
}
