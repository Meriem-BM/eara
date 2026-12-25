import { Frame } from '@web/components/onboarding/frame.tsx';
import { Loading } from '@web/components/ui/loading.tsx';

export default function OnboardingLoading() {
  return (
    <Frame side={null}>
      <Loading />
    </Frame>
  );
}
