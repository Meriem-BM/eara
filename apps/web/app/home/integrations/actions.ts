'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { SignInStart } from '@eara/core';
import { shownCompany } from '@web/data/membership.ts';
import { api, apiNoContent } from '@web/lib/api.ts';

const PAGE = '/home/integrations';

/** Off to Google's sign-in, which comes back to /calendar/google/callback. */
export async function connectCalendar(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form, PAGE);
  const { url } = await api(SignInStart, '/calendar/google/start', { method: 'POST', workspaceId });
  redirect(url);
}

export async function disconnectCalendar(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form, PAGE);
  await apiNoContent('/calendar/google', { method: 'DELETE', workspaceId });
  revalidatePath(PAGE);
}

/** Off to GitHub's sign-in, which comes back to /github/callback. */
export async function connectGithub(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form, PAGE);
  const { url } = await api(SignInStart, '/github/start', { method: 'POST', workspaceId });
  redirect(url);
}

export async function disconnectGithub(form: FormData): Promise<void> {
  const { workspaceId } = await shownCompany(form, PAGE);
  await apiNoContent('/github', { method: 'DELETE', workspaceId });
  revalidatePath(PAGE);
}
