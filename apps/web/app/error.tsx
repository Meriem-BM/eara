'use client';

import { Button } from '@web/components/ui/button.tsx';
import { Notice } from '@web/components/ui/notice.tsx';

/** Any page that failed to load: the API is down, slow, or refused something unexpected. */
export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Notice title="This page didn’t load" text="Something went wrong on our side.">
      <Button type="button" onClick={retry}>
        Try again
      </Button>
    </Notice>
  );
}
