import { currentUser } from '@clerk/nextjs/server';
import { AssistantView } from '@eara/core';
import { redirect } from 'next/navigation';
import { api } from '../../lib/api.ts';
import { currentMembership } from '../../lib/membership.ts';
import { HireChat } from './hire-chat.tsx';

/** Set up the company, or finish a setup that failed half-way (the company exists, the hire doesn't). */
async function needsHire(): Promise<boolean> {
  const membership = await currentMembership();
  if (membership === null) return true;
  if (membership.role !== 'owner') return false;
  const assistant = await api(AssistantView, '/assistant', { workspaceId: membership.workspaceId });
  return !assistant.hired;
}

export default async function Start() {
  if (!(await needsHire())) redirect('/home');
  const user = await currentUser();
  const yourName = [user?.firstName, user?.lastName].filter(Boolean).join(' ');
  return <HireChat yourName={yourName} />;
}
