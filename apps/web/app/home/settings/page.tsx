import { AssistantView } from '@eara/core';
import { PageTitle } from '../../../components/dashboard/parts.tsx';
import { api } from '../../../lib/api.ts';
import { requireMembership } from '../../../lib/membership.ts';
import { SettingsForm } from './form.tsx';

export default async function Settings() {
  const { workspaceId } = await requireMembership();
  const assistant = await api(AssistantView, '/assistant', { workspaceId });
  const timezones = Intl.supportedValuesOf('timeZone');
  // Keep the saved zone selectable even if this runtime spells it differently.
  if (!timezones.includes(assistant.timezone)) timezones.unshift(assistant.timezone);
  return (
    <div className="animate-rise">
      <PageTitle
        title="Settings"
        lead={`Who ${assistant.name} is, and how it works for ${assistant.company}.`}
      />
      <SettingsForm
        canEdit={assistant.canEdit}
        timezones={timezones}
        values={{
          name: assistant.name,
          role: assistant.role,
          language: assistant.languages[0] ?? 'en',
          briefingHour: assistant.briefingHour,
          timezone: assistant.timezone,
        }}
      />
    </div>
  );
}
