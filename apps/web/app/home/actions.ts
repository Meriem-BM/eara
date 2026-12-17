'use server';

import { AssistantUpdate } from '@eara/core';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { ApiError, api, apiNoContent } from '../../lib/api.ts';
import { requireMembership } from '../../lib/membership.ts';

export interface ActionState {
  error: string | null;
  done: string | null;
}

const failed = (error: string): ActionState => ({ error, done: null });

/** The owner changes who the assistant is and when it briefs. */
export async function saveSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const hour = String(form.get('briefingHour'));
  const patch = AssistantUpdate.safeParse({
    name: form.get('name'),
    role: form.get('role'),
    languages: [form.get('language')],
    timezone: form.get('timezone'),
    briefingHour: hour === 'none' ? null : Number(hour),
  });
  if (!patch.success) return failed('Check the name, role and time zone.');
  const { workspaceId } = await requireMembership();
  try {
    await apiNoContent('/assistant', { method: 'PUT', body: patch.data, workspaceId });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return failed('Only the person who hired the assistant can change it.');
    }
    throw error;
  }
  revalidatePath('/home', 'layout');
  return { error: null, done: 'Saved' };
}

const Meeting = z.object({
  meetingUrl: z.url({ protocol: /^https$/ }),
  title: z.string().trim().min(1).max(200),
});

/** Sends the assistant into a meeting now, from its link. */
export async function joinMeeting(_: ActionState, form: FormData): Promise<ActionState> {
  const body = Meeting.safeParse({ meetingUrl: form.get('meetingUrl'), title: form.get('title') });
  if (!body.success) return failed('Paste the meeting’s https link and give it a name.');
  const { workspaceId } = await requireMembership();
  try {
    await api(z.object({ botId: z.string() }), '/meetings/join', {
      method: 'POST',
      body: body.data,
      workspaceId,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return failed('Meetings aren’t set up on this server yet.');
    }
    throw error;
  }
  return { error: null, done: 'On its way: it joins in a minute or so.' };
}

/** A new forwarding address. It's shown once: only a hash of it is kept. */
export async function newForwardingAddress(_: ActionState): Promise<ActionState> {
  const { workspaceId } = await requireMembership();
  try {
    const { address } = await api(z.object({ address: z.string() }), '/channels/email/address', {
      method: 'POST',
      workspaceId,
    });
    revalidatePath('/home/channels');
    return { error: null, done: address };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return failed('Email isn’t set up on this server yet.');
    }
    throw error;
  }
}
