import { Frame } from '@web/components/onboarding/frame.tsx';
import { Loading } from '@web/components/ui/loading.tsx';

export default function OnboardingLoading() {
  return (
    <Frame>
      <div className="mx-auto flex w-full max-w-110 flex-1 items-center pb-16">
        <Loading />
      </div>
    </Frame>
  );
}
