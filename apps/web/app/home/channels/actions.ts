'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { GoogleStart } from '@eara/core';
import { type FormState, failed, succeeded, textOf } from '@web/common/utils/form.ts';
import { requireMembership } from '@web/data/membership.ts';
import { api, apiNoContent } from '@web/lib/api.ts';
import { orNull } from '@web/lib/errors.ts';

const Meeting = z.object({
  meetingUrl: z.url({ protocol: /^https$/ }),
  title: z.string().trim().min(1).max(200),
});
const MeetingJoined = z.object({ botId: z.string() });
const NewAddress = z.object({ address: z.string() });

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

/** `done` is the address: only a hash of it is kept, so it can't be shown again. */
export async function newForwardingAddress(_: FormState): Promise<FormState> {
  const { workspaceId } = await requireMembership();
  const created = await orNull(
    api(NewAddress, '/channels/email/address', { method: 'POST', workspaceId }),
  );
  if (created === null) return failed('Email isn’t set up on this server yet.');
  revalidatePath('/home/channels');
  return succeeded(created.address);
}

/** Off to Google's sign-in, which comes back to /calendar/google/callback. */
export async function connectCalendar(): Promise<void> {
  const { workspaceId } = await requireMembership();
  const { url } = await api(GoogleStart, '/calendar/google/start', { method: 'POST', workspaceId });
  redirect(url);
}

export async function disconnectCalendar(): Promise<void> {
  const { workspaceId } = await requireMembership();
  await apiNoContent('/calendar/google', { method: 'DELETE', workspaceId });
  redirect('/home/channels');
}
