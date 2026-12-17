import { AssistantView } from '@eara/core';
import {
  BrandLogo,
  Group,
  PageTitle,
  Row,
  rowButton,
  Soon,
} from '../../../components/dashboard/parts.tsx';
import { api } from '../../../lib/api.ts';
import { requireMembership } from '../../../lib/membership.ts';

const agents = [
  { logo: 'claude', name: 'Claude', detail: 'Desktop, web and Claude Code' },
  { logo: 'openai', name: 'ChatGPT', detail: 'Through connectors' },
  { logo: 'cursor', name: 'Cursor', detail: 'For engineers who want decisions next to the code' },
];

export default async function PersonalAgents() {
  const { workspaceId } = await requireMembership();
  const assistant = await api(AssistantView, '/assistant', { workspaceId });
  return (
    <div className="animate-rise">
      <PageTitle
        title="Personal agents"
        lead={`Your own AI, with ${assistant.company}’s memory.`}
      />
      <section className="mt-7 flex flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_0_0_1px_var(--color-line)] sm:flex-row">
        <div className="flex items-center bg-[radial-gradient(90%_90%_at_20%_10%,rgba(143,180,255,0.25),transparent_60%)] bg-sky p-[18px] sm:w-[300px] sm:shrink-0">
          <div className="w-full rounded-xl bg-surface p-3 text-[12.5px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]">
            <p className="text-[11.5px] font-semibold text-faint">You · in Claude</p>
            <p className="mb-2 text-ink-2">What did we promise our biggest customer last week?</p>
            <p className="text-[11.5px] font-semibold text-faint">
              Claude · using {assistant.name}
            </p>
            <p className="text-ink-2">
              A 10% discount if they renew by March 14, agreed in the pricing sync.
            </p>
          </div>
        </div>
        <div className="p-[22px]">
          <h2 className="text-[17px] font-semibold">Ask from wherever you work</h2>
          <p className="mt-1.5 mb-3.5 max-w-[460px] leading-normal text-muted">
            Connect Claude, ChatGPT or Cursor to {assistant.name}. They can read only what you can
            see, and never change anything.
          </p>
          <Soon />
        </div>
      </section>
      <Group title="Agents">
        {agents.map((agent) => (
          <Row
            key={agent.name}
            icon={<BrandLogo name={agent.logo} />}
            title={agent.name}
            detail={agent.detail}
          >
            <button type="button" className={`${rowButton} btn-line`} disabled>
              Connect
            </button>
          </Row>
        ))}
      </Group>
    </div>
  );
}
