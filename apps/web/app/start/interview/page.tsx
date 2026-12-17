import { AssistantView, InterviewStatus } from '@eara/core';
import { redirect } from 'next/navigation';
import { Onboarding } from '../../../components/onboarding.tsx';
import { Arrow, LinkButton } from '../../../components/ui.tsx';
import { api } from '../../../lib/api.ts';
import { requireMembership } from '../../../lib/membership.ts';
import { AnswerForm } from './answer-form.tsx';

export default async function Interview() {
  const { workspaceId } = await requireMembership();
  const [status, assistant] = await Promise.all([
    api(InterviewStatus, '/interview', { workspaceId }),
    api(AssistantView, '/assistant', { workspaceId }),
  ]);
  if (!status.canAnswer) redirect('/home');

  if (status.question === null) {
    return (
      <Onboarding
        step={2}
        title={`${assistant.name} is ready to start`}
        lead={`${assistant.name} will keep learning as you work together.`}
      >
        <LinkButton href="/start/team">
          Continue
          <Arrow />
        </LinkButton>
      </Onboarding>
    );
  }
  return (
    <AnswerForm
      key={status.step}
      assistantName={assistant.name}
      company={assistant.company}
      step={status.step}
      total={status.total}
      question={status.question}
      example={status.example}
    />
  );
}
