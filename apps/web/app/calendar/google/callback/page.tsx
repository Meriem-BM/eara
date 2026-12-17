import { GoogleConnected } from '@eara/core';
import { redirect } from 'next/navigation';
import { Card, LinkButton, Screen } from '../../../../components/ui.tsx';
import { ApiError, api } from '../../../../lib/api.ts';
import { requireMembership } from '../../../../lib/membership.ts';

/** Where Google sends the browser back after sign-in: finish connecting, then home. */
export default async function GoogleCallback(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.searchParams;
  const code = typeof params.code === 'string' ? params.code : null;
  const state = typeof params.state === 'string' ? params.state : null;
  const { workspaceId } = await requireMembership();

  let problem: string | null = null;
  if (code === null || state === null) {
    problem = 'Google did not give access, so nothing was connected.';
  } else {
    try {
      await api(GoogleConnected, '/calendar/google/connect', {
        method: 'POST',
        workspaceId,
        body: { code, state },
      });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500) throw error;
      problem =
        error.code === 'forbidden'
          ? 'This sign-in took too long or was started elsewhere. Try again from your home page.'
          : 'Calendar access was not given. Tick the calendar box on Google’s screen and try again.';
    }
  }
  if (problem === null) redirect('/home/channels');

  return (
    <Screen title="Calendar not connected" lead={problem}>
      <Card>
        <LinkButton href="/home">Back home</LinkButton>
      </Card>
    </Screen>
  );
}
