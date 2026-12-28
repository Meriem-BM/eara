import type { Metadata } from 'next';
import { SettingsForm } from '@web/components/home/settings/form.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const { workspaceId } = await requireMembership();
  const assistant = await getAssistant(workspaceId);
  return (
    <Page
      title="Settings"
      lead={`Who ${assistant.name} is, and how it works for ${assistant.company}.`}
    >
      <SettingsForm
        workspaceId={workspaceId}
        assistant={assistant}
        timezones={timezonesWith(assistant.timezone)}
      />
    </Page>
  );
}

/** Every time zone, with the saved one even if this server spells it differently. */
function timezonesWith(saved: string): string[] {
  const known = Intl.supportedValuesOf('timeZone');
  return known.includes(saved) ? known : [saved, ...known];
}
