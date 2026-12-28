import type { Metadata } from 'next';
import { LinkButton } from '@web/components/ui/button.tsx';
import { Notice } from '@web/components/ui/notice.tsx';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <Notice title="We looked everywhere" text="This page doesn’t exist, or it moved.">
      <LinkButton href="/">Back to Eara</LinkButton>
    </Notice>
  );
}
