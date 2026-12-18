import { getMyChannels, getSlack } from './channels.ts';
import { getMembers } from './team.ts';

/** The sidebar's numbers (people on the team, channels you can talk to it on) and your name. */
export async function getSidebar(workspaceId: string) {
  const [members, mine, slack] = await Promise.all([
    getMembers(workspaceId),
    getMyChannels(workspaceId),
    getSlack(workspaceId),
  ]);
  const connected = [mine.telegram, mine.discord, slack?.teamName != null].filter(Boolean);
  return {
    counts: { '/home/team': members.length, '/home/channels': connected.length },
    yourName: members.find((member) => member.you)?.name ?? 'You',
  };
}
