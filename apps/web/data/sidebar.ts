import { getChatConnections } from './channels.ts';
import { getMembers } from './team.ts';

/** The sidebar's numbers (people on the team, channels you can talk to it on) and your name. */
export async function getSidebar(workspaceId: string) {
  const [members, { connections }] = await Promise.all([
    getMembers(workspaceId),
    getChatConnections(workspaceId),
  ]);
  const connected = connections.filter((channel) => channel.connected);
  return {
    counts: { '/home/team': members.length, '/home/channels': connected.length },
    yourName: members.find((member) => member.you)?.name ?? 'You',
  };
}
