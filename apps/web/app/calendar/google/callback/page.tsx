import { redirect } from 'next/navigation';
import { GoogleConnected } from '@eara/core';
import { NotConnected } from '@web/components/ui/not-connected.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { api } from '@web/lib/api.ts';
import { refusalOf } from '@web/lib/errors.ts';

type Params = Record<string, string | string[] | undefined>;

const TITLE = 'Calendar not connected';

/** Where Google sends the browser back after sign-in. */
export default async function GoogleCallbackPage(props: { searchParams: Promise<Params> }) {
  const { code, state } = await props.searchParams;
  const { workspaceId } = await requireMembership();
  if (typeof code !== 'string' || typeof state !== 'string') {
    return (
      <NotConnected title={TITLE} why="Google did not give access, so nothing was connected." />
    );
  }

  const problem = await connect(workspaceId, { code, state });
  if (problem !== null) return <NotConnected title={TITLE} why={problem} />;
  redirect('/home/channels');
}

/** What went wrong, or null once it's connected. */
async function connect(
  workspaceId: string,
  body: { code: string; state: string },
): Promise<string | null> {
  const refusal = await refusalOf(
    api(GoogleConnected, '/calendar/google/connect', { method: 'POST', workspaceId, body }),
  );
  if (refusal === null) return null;
  return refusal.code === 'forbidden'
    ? 'This took too long or was started by someone else. Try again from the Channels page.'
    : 'Calendar access was not given. Tick the calendar box on Google’s screen and try again.';
}
