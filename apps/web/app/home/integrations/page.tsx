import { IntegrationsBrowser } from '@web/components/home/integrations/browser.tsx';
import { Calendar } from '@web/components/home/integrations/calendar.tsx';
import { PLUGIN_GROUPS, SKILL_GROUPS } from '@web/components/home/integrations/catalog.ts';
import { Github } from '@web/components/home/integrations/github.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { Group } from '@web/components/ui/row.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { getChannelSetup } from '@web/data/channels.ts';
import { getCalendar, getGithub } from '@web/data/integrations.ts';
import { requireMembership } from '@web/data/membership.ts';

/** The accounts a member connects, then the plugins and skills still to come. */
export default async function IntegrationsPage() {
  const { workspaceId } = await requireMembership();
  const [{ name }, setup, calendar, github] = await Promise.all([
    getAssistant(workspaceId),
    getChannelSetup(workspaceId),
    getCalendar(workspaceId),
    getGithub(workspaceId),
  ]);
  return (
    <Page title="Integrations" lead={`The tools ${name} works with, and how it does things.`}>
      <Group title="Your own accounts">
        <Calendar
          workspaceId={workspaceId}
          assistantName={name}
          calendar={calendar}
          missing={setup.calendar.missing}
        />
        <Github
          workspaceId={workspaceId}
          assistantName={name}
          status={github}
          missing={setup.github.missing}
        />
      </Group>
      <IntegrationsBrowser plugins={PLUGIN_GROUPS} skills={SKILL_GROUPS(name)} />
    </Page>
  );
}
