import type { Metadata } from 'next';
import { Preview } from '@web/components/home/agents/preview.tsx';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'Personal agents' };

const AGENTS = [
  { logo: 'claude', name: 'Claude', detail: 'Desktop, web and Claude Code' },
  { logo: 'openai', name: 'ChatGPT', detail: 'Through connectors' },
  { logo: 'cursor', name: 'Cursor', detail: 'For engineers who want decisions next to the code' },
];

export default async function AgentsPage() {
  const { workspaceId } = await requireMembership();
  const assistant = await getAssistant(workspaceId);
  return (
    <Page title="Personal agents" lead={`Your own AI, with ${assistant.company}’s memory.`}>
      <Preview assistantName={assistant.name} />
      <Group title="Agents">
        {AGENTS.map(({ logo, name, detail }) => (
          <Row key={name} icon={<ServiceLogo name={logo} />} title={name} detail={detail}>
            <Button type="button" size="small" variant="line" disabled>
              Connect
            </Button>
          </Row>
        ))}
      </Group>
    </Page>
  );
}
