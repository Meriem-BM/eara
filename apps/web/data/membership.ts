import { redirect } from 'next/navigation';
import { Memberships } from '@eara/core';
import { api } from '@web/lib/api.ts';

export type Membership = Memberships[number];

export async function currentMembership(): Promise<Membership | null> {
  const memberships = await api(Memberships, '/workspaces');
  // Several companies (through invites) is possible; a switcher comes later.
  return memberships[0] ?? null;
}

/** The company they work in, or off to set one up. */
export async function requireMembership(): Promise<Membership> {
  const membership = await currentMembership();
  if (membership === null) redirect('/onboarding');
  return membership;
}
