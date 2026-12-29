'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { type FormState, failed, SWITCHED, succeeded, textOf } from '@web/common/utils/form.ts';
import { newSlackInstall } from '@web/data/channels.ts';
import { companyOf, shownCompany } from '@web/data/membership.ts';
import { api, apiNoContent } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

const PAGE = '/home/channels';

const Meeting = z.object({
  meetingUrl: z.url({ protocol: /^https$/ }),
  title: z.string().trim().min(1).max(200),
});
const MeetingJoined = z.object({ botId: z.string() });

export async function joinMeeting(_: FormState, form: FormData): Promise<FormState> {
  const meeting = Meeting.safeParse({
    meetingUrl: textOf(form, 'meetingUrl'),
    title: textOf(form, 'title'),
  });
  if (!meeting.success) return failed('Paste the meeting’s https link and give it a name.');

  const company = await companyOf(form);
  if (company === null) return failed(SWITCHED);
  const { workspaceId } = company;
  try {
    await api(MeetingJoined, '/meetings/join', { method: 'POST', body: meeting.data, workspaceId });
  } catch (error) {
    return failed(
      messageFor(error, {
        not_found: 'Meetings aren’t set up on this server yet.',
        limit_reached:
          'Your company has used its meeting time for today. There’s more after midnight UTC.',
        channel_unavailable: 'The meeting service didn’t take this link. Check it and try again.',
      }),
    );
  }
  return succeeded('On its way: it joins in a minute or so.');
}

/** Off to Slack's consent screen, which comes back to /slack/callback. */
export async function addSlack(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form, PAGE);
  const { url } = await newSlackInstall(workspaceId);
  redirect(url);
}

export async function removeSlack(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form, PAGE);
  await apiNoContent('/slack', { method: 'DELETE', workspaceId });
  revalidatePath(PAGE);
}
