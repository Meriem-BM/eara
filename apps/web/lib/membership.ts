import { Memberships as MembershipList, type Memberships } from '@eara/core';
import { redirect } from 'next/navigation';
import { api } from './api.ts';

/** The company the signed-in person works in, or null before they have one. */
export async function currentMembership(): Promise<Memberships[number] | null> {
  const memberships = await api(MembershipList, '/workspaces');
  // Several companies (through invites) is possible; a switcher comes later.
  return memberships[0] ?? null;
}

/** The company, or off to set one up: for every page past sign-up. */
export async function requireMembership(): Promise<Memberships[number]> {
  const membership = await currentMembership();
  if (membership === null) redirect('/start');
  return membership;
}
