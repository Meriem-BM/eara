import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Frame } from '@web/components/onboarding/frame.tsx';
import { Said } from '@web/components/onboarding/interview/message.tsx';
import { Question } from '@web/components/onboarding/interview/question.tsx';
import { interviewSide } from '@web/components/onboarding/sides.ts';
import { LinkButton } from '@web/components/ui/button.tsx';
import { getAssistant, getInterview } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'Questions' };

interface InterviewPageProps {
  /** `question` is one they already answered, counted from 1. */
  searchParams: Promise<{ question?: string | string[] }>;
}

export default async function InterviewPage({ searchParams }: InterviewPageProps) {
  const { workspaceId } = await requireMembership();
  const [interview, assistant, asked] = await Promise.all([
    getInterview(workspaceId),
    getAssistant(workspaceId),
    searchParams,
  ]);
  if (!interview.canAnswer) redirect('/home');

  const { step, questions } = interview;
  const chosen = Number(asked.question) - 1;
  const correcting = Number.isInteger(chosen) && chosen >= 0 && chosen < step;
  const at = correcting ? chosen : step;
  return (
    <Frame side={interviewSide(interview, correcting)} step="Questions">
      {at < questions.length ? (
        <Question
          key={at}
          workspaceId={workspaceId}
          company={assistant.company}
          language={assistant.languages[0] ?? 'en'}
          questions={questions}
          at={at}
          correcting={correcting}
        />
      ) : (
        <Answered total={questions.length} />
      )}
    </Frame>
  );
}

function Answered({ total }: { total: number }) {
  return (
    <>
      <Said>That’s all of them. Thank you!</Said>
      <div className="mt-6.5 flex flex-wrap items-center gap-1.5">
        <LinkButton href="/onboarding/ready">Continue</LinkButton>
        <LinkButton href={`/onboarding/interview?question=${total}`} variant="quiet">
          Back
        </LinkButton>
      </div>
    </>
  );
}
