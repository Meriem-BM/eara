import { redirect } from 'next/navigation';
import { currentMembership } from '../lib/membership.ts';

/** Signed in: straight to the company, or to setting one up. */
export default async function Index() {
  redirect((await currentMembership()) === null ? '/start' : '/home');
}
