import type { ChatRef } from '@eara/core';
import type { HandlerDeps } from '../common/types/jobs.ts';

/** Writes to someone in one of their chats. False when that channel isn't set up any more. */
export type Tell = (chat: ChatRef, text: string) => Promise<boolean>;

/** The agent names a Discord chat with this in front. Discord doesn't. */
const DISCORD = /^discord:/;

/** The chat as its channel names it to the agent, so a yes there finds what was asked. */
export const conversationRef = ({ channel, ref }: ChatRef): string =>
  channel === 'discord' ? `discord:${ref}` : ref;

export function createTell({
  telegram,
  slack,
  discord,
}: Pick<HandlerDeps, 'telegram' | 'slack' | 'discord'>): Tell {
  return async ({ channel, ref }, text) => {
    switch (channel) {
      case 'telegram':
        if (telegram === null) return false;
        await telegram.sendMessage(ref, text);
        return true;
      case 'discord':
        if (discord === null) return false;
        await discord.client.send(ref.replace(DISCORD, ''), text);
        return true;
      case 'slack': {
        // As `conversationRef` names it: the team, then the chat.
        const [teamId = '', chat = ''] = ref.split(':');
        const install = await slack?.installs.find(teamId);
        if (!install || slack === null) return false;
        await slack.api.post(install.botToken, { channel: chat, text });
        return true;
      }
    }
  };
}
