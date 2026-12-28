import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { Memberships } from '@eara/core';
import { chooseMembership, isShownFor } from '@web/common/utils/membership.ts';
import { api } from '@web/lib/api.ts';

export type Membership = Memberships[number];

const COOKIE = 'eara_company';
const YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Asked once per page, however many parts of it need them. */
export const getMemberships = cache((): Promise<Memberships> => api(Memberships, '/workspaces'));

/** The company they have open, out of those they belong to. */
export async function currentMembership(): Promise<Membership | null> {
  const [memberships, jar] = await Promise.all([getMemberships(), cookies()]);
  return chooseMembership(memberships, jar.get(COOKIE)?.value);
}

/** The company they work in, or off to set one up. */
export async function requireMembership(): Promise<Membership> {
  const membership = await currentMembership();
  if (membership === null) redirect('/onboarding');
  return membership;
}

/** The company a form was shown for, or null when another one was opened since. */
export async function companyOf(form: FormData): Promise<Membership | null> {
  const membership = await requireMembership();
  return isShownFor(form, membership.workspaceId) ? membership : null;
}

/** The same, but when another one was opened since, the page is shown again, for that one. */
export async function shownCompany(
  form: FormData,
  page: '/home/channels' | '/home/integrations' | '/home/team',
): Promise<Membership> {
  return (await companyOf(form)) ?? redirect(page);
}

/** Opens this company from now on. Only a choice: the API checks they belong to it. */
export async function openCompany(workspaceId: string): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: YEAR_SECONDS,
  });
}
