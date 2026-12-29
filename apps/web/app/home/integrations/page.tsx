import type { Metadata } from 'next';
import { pluginsOf } from '@web/common/utils/plugins.ts';
import { PLUGINS } from '@web/components/home/integrations/catalog.ts';
import { Item } from '@web/components/home/integrations/item.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { getCalendar, getGithub } from '@web/data/integrations.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'Integrations' };

/** The tools the assistant can reach, as this member has them. */
export default async function IntegrationsPage() {
  const { workspaceId } = await requireMembership();
  const [{ name }, calendar, github] = await Promise.all([
    getAssistant(workspaceId),
    getCalendar(workspaceId),
    getGithub(workspaceId),
  ]);
  const plugins = pluginsOf({ calendar, github });
  return (
    <Page title="Integrations" lead={`The tools ${name} works with. What you add is only for you.`}>
      <ul className="mt-6 grid gap-x-10 gap-y-1 sm:grid-cols-2">
        {PLUGINS.map((item) => (
          <Item key={item.id} item={item} plugin={plugins[item.id]} workspaceId={workspaceId} />
        ))}
      </ul>
    </Page>
  );
}
