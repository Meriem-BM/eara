import { redirect } from 'next/navigation';
import { Finished } from '@web/components/onboarding/interview/finished.tsx';
import { AnswerForm } from '@web/components/onboarding/interview/form.tsx';
import { getAssistant, getInterview } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';

export default async function InterviewPage() {
  const { workspaceId } = await requireMembership();
  const [interview, assistant] = await Promise.all([
    getInterview(workspaceId),
    getAssistant(workspaceId),
  ]);
  if (!interview.canAnswer) redirect('/home');

  const { name, company } = assistant;
  if (interview.question === null) return <Finished name={name} />;
  return (
    <AnswerForm
      key={interview.step}
      workspaceId={workspaceId}
      assistantName={name}
      company={company}
      step={interview.step}
      total={interview.total}
      question={interview.question}
      example={interview.example}
    />
  );
}
