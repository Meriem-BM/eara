import { redirect } from 'next/navigation';
import { SayHi } from '@web/components/onboarding/say-hi.tsx';
import { getFirstChannels } from '@web/data/first-channels.ts';
import { requireMembership } from '@web/data/membership.ts';

/** The last step: off to where they'll really talk to Eara, which greets them there. */
export default async function ChannelPage() {
  const channels = await getFirstChannels(await requireMembership());
  if (channels.offered.length === 0) redirect('/home');
  return <SayHi {...channels} />;
}
