import { pluginsOf } from '@web/common/utils/plugins.ts';
import { IntegrationsBrowser } from '@web/components/home/integrations/browser.tsx';
import { PLUGIN_GROUPS, SKILL_GROUPS } from '@web/components/home/integrations/catalog.ts';
import { Page } from '@web/components/ui/page.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { getChannelSetup } from '@web/data/channels.ts';
import { getCalendar, getGithub } from '@web/data/integrations.ts';
import { requireMembership } from '@web/data/membership.ts';

/** Plugins (the tools the assistant can reach) and skills (how it does things). */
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
      <IntegrationsBrowser
        workspaceId={workspaceId}
        plugins={PLUGIN_GROUPS}
        skills={SKILL_GROUPS(name)}
        added={pluginsOf({ setup, calendar, github })}
      />
    </Page>
  );
}
