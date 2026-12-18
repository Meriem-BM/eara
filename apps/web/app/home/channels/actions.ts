'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { type FormState, failed, succeeded, textOf } from '@web/common/utils/form.ts';
import { requireMembership } from '@web/data/membership.ts';
import { api, apiNoContent } from '@web/lib/api.ts';
import { orNull } from '@web/lib/errors.ts';

const Meeting = z.object({
  meetingUrl: z.url({ protocol: /^https$/ }),
  title: z.string().trim().min(1).max(200),
});
const MeetingJoined = z.object({ botId: z.string() });
const Started = z.object({ url: z.url() });

export async function joinMeeting(_: FormState, form: FormData): Promise<FormState> {
  const meeting = Meeting.safeParse({
    meetingUrl: textOf(form, 'meetingUrl'),
    title: textOf(form, 'title'),
  });
  if (!meeting.success) return failed('Paste the meeting’s https link and give it a name.');

  const { workspaceId } = await requireMembership();
  const joined = await orNull(
    api(MeetingJoined, '/meetings/join', { method: 'POST', body: meeting.data, workspaceId }),
  );
  if (joined === null) return failed('Meetings aren’t set up on this server yet.');
  return succeeded('On its way: it joins in a minute or so.');
}

/** Off to Slack's consent screen, which comes back to /slack/callback. */
export async function addSlack(): Promise<void> {
  const { workspaceId } = await requireMembership();
  const { url } = await api(Started, '/slack/start', { method: 'POST', workspaceId });
  redirect(url);
}

export async function removeSlack(): Promise<void> {
  const { workspaceId } = await requireMembership();
  await apiNoContent('/slack', { method: 'DELETE', workspaceId });
  revalidatePath('/home/channels');
}
