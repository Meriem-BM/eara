'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { SignInStart } from '@eara/core';
import { type FormState, failed, SWITCHED, succeeded, textOf } from '@web/common/utils/form.ts';
import { newSlackInstall } from '@web/data/channels.ts';
import { companyOf, type Membership } from '@web/data/membership.ts';
import { api, apiNoContent } from '@web/lib/api.ts';
import { messageFor } from '@web/lib/errors.ts';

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
        channel_unavailable: 'The meeting service didn’t take this link. Check it and try again.',
      }),
    );
  }
  return succeeded('On its way: it joins in a minute or so.');
}

/** Off to Slack's consent screen, which comes back to /slack/callback. */
export async function addSlack(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form);
  const { url } = await newSlackInstall(workspaceId);
  redirect(url);
}

export async function removeSlack(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form);
  await apiNoContent('/slack', { method: 'DELETE', workspaceId });
  revalidatePath('/home/channels');
}

/** Off to Google's sign-in, which comes back to /calendar/google/callback. */
export async function connectCalendar(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form);
  const { url } = await api(SignInStart, '/calendar/google/start', { method: 'POST', workspaceId });
  redirect(url);
}

export async function disconnectCalendar(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form);
  await apiNoContent('/calendar/google', { method: 'DELETE', workspaceId });
  revalidatePath('/home/channels');
}

/** Off to GitHub's sign-in, which comes back to /github/callback. */
export async function connectGithub(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form);
  const { url } = await api(SignInStart, '/github/start', { method: 'POST', workspaceId });
  redirect(url);
}

export async function disconnectGithub(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form);
  await apiNoContent('/github', { method: 'DELETE', workspaceId });
  revalidatePath('/home/channels');
}

/** If another company was opened since, the page is shown again, for that one. */
async function shownCompany(form: FormData): Promise<Membership> {
  return (await companyOf(form)) ?? redirect('/home/channels');
}
