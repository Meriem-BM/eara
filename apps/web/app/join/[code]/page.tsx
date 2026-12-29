import { auth } from '@clerk/nextjs/server';
import type { Metadata } from 'next';
import { ticketPath } from '@web/common/utils/invitation.ts';
import { JoinForm } from '@web/components/join/form.tsx';
import { Welcome } from '@web/components/join/welcome.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { joinSide } from '@web/components/onboarding/sides.ts';
import { signedInName } from '@web/data/user.ts';

export const metadata: Metadata = { title: 'Join your team' };

interface JoinPageProps {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function JoinPage({ params, searchParams }: JoinPageProps) {
  const { code } = await params;
  const { userId } = await auth();
  return (
    <Screen
      side={joinSide}
      title="Your team is on Eara"
      lead="Eara is the AI teammate that remembers what you decide together, and shows where each answer came from."
    >
      {userId === null ? (
        <Welcome code={code} invitedPath={ticketPath(code, await searchParams)} />
      ) : (
        <JoinForm code={code} yourName={await signedInName()} />
      )}
    </Screen>
  );
}
