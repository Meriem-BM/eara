import { redirect } from 'next/navigation';
import { GoogleConnected } from '@eara/core';
import { NotConnected } from '@web/components/calendar/problem.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { api } from '@web/lib/api.ts';
import { ApiError } from '@web/lib/errors.ts';

type Params = Record<string, string | string[] | undefined>;

/** Where Google sends the browser back after sign-in. */
export default async function CallbackPage(props: { searchParams: Promise<Params> }) {
  const { code, state } = await props.searchParams;
  const { workspaceId } = await requireMembership();
  if (typeof code !== 'string' || typeof state !== 'string') {
    return <NotConnected why="Google did not give access, so nothing was connected." />;
  }

  const problem = await connect(workspaceId, { code, state });
  if (problem !== null) return <NotConnected why={problem} />;
  redirect('/home/channels');
}

/** What went wrong, or null once it's connected. */
async function connect(
  workspaceId: string,
  body: { code: string; state: string },
): Promise<string | null> {
  try {
    await api(GoogleConnected, '/calendar/google/connect', { method: 'POST', workspaceId, body });
    return null;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status >= 500) throw error;
    return error.code === 'forbidden'
      ? 'This sign-in took too long or was started elsewhere. Try again from your home page.'
      : 'Calendar access was not given. Tick the calendar box on Google’s screen and try again.';
  }
}
