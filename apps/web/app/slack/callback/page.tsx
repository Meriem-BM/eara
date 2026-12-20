import { redirect } from 'next/navigation';
import { z } from 'zod';
import { NotConnected } from '@web/components/ui/not-connected.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { api } from '@web/lib/api.ts';
import { ApiError } from '@web/lib/errors.ts';

type Params = Record<string, string | string[] | undefined>;

const TITLE = 'Slack not added';
const Added = z.object({ teamName: z.string() });

/** Where Slack sends the browser back after the owner adds Eara. */
export default async function SlackCallbackPage(props: { searchParams: Promise<Params> }) {
  const { code, state } = await props.searchParams;
  const { workspaceId } = await requireMembership();
  if (typeof code !== 'string' || typeof state !== 'string') {
    return <NotConnected title={TITLE} why="Slack did not give access, so nothing was added." />;
  }

  const problem = await add(workspaceId, { code, state });
  if (problem !== null) return <NotConnected title={TITLE} why={problem} />;
  redirect('/home/channels');
}

/** What went wrong, or null once it's added. */
async function add(
  workspaceId: string,
  body: { code: string; state: string },
): Promise<string | null> {
  try {
    await api(Added, '/slack/connect', { method: 'POST', workspaceId, body });
    return null;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status >= 500) throw error;
    if (error.code === 'conflict') return 'This Slack is already connected to another company.';
    return error.code === 'forbidden'
      ? 'This took too long or was started by someone else. Try again from the Channels page.'
      : 'Slack did not give access. Try again from the Channels page.';
  }
}
