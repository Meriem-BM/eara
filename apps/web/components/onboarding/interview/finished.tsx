import { Arrow } from '@web/components/icon-components/arrow.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { LinkButton } from '@web/components/ui/button.tsx';

export function Finished({ name }: { name: string }) {
  return (
    <Screen
      step={2}
      title={`${name} is ready to start`}
      lead={`${name} will keep learning as you work together.`}
    >
      <LinkButton href="/onboarding/team">
        Continue
        <Arrow />
      </LinkButton>
    </Screen>
  );
}
