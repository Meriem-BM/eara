'use client';

import { Logo } from '@web/components/icon-components/logo.tsx';
import { Button } from '@web/components/ui/button.tsx';

/** Any page that failed to load: the API is down, slow, or refused something unexpected. */
export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-110 flex-col justify-center px-5 py-16">
      <Logo />
      <h1 className="mt-10 text-[34px] leading-[1.12] font-semibold tracking-[-0.035em]">
        This page didn't load
      </h1>
      <p className="mt-3.5 text-[16.5px] text-muted">Something went wrong on our side.</p>
      <div className="mt-8">
        <Button type="button" onClick={retry}>
          Try again
        </Button>
      </div>
    </main>
  );
}
