import { redirect } from 'next/navigation';
import { currentMembership } from '@web/data/membership.ts';

export default async function RootPage() {
  redirect((await currentMembership()) === null ? '/onboarding' : '/home');
}
