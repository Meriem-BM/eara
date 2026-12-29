import type { Metadata } from 'next';
import { LinkButton } from '@web/components/ui/button.tsx';
import { Empty } from '@web/components/ui/empty.tsx';
import { Page } from '@web/components/ui/page.tsx';

export const metadata: Metadata = { title: 'Activity' };

export default function ActivityPage() {
  return (
    <Page title="Activity" lead="Your own conversations in full; the rest of the team as counts.">
      <Empty
        character="briefing"
        title="Nothing to show yet"
        text="This page is still being built. Your conversations with Eara will show up here."
      >
        <LinkButton href="/home/channels" size="small" variant="line">
          Talk to Eara
        </LinkButton>
      </Empty>
    </Page>
  );
}
