import type { ChatRef } from '@eara/core';
import type { HandlerDeps } from '../common/types/jobs.ts';

/** Writes to someone in the chat they asked in. Nothing when that channel isn't set up any more. */
export type Tell = (chat: ChatRef, text: string) => Promise<void>;

export function createTell({
  telegram,
  slack,
  discord,
}: Pick<HandlerDeps, 'telegram' | 'slack' | 'discord'>): Tell {
  return async ({ channel, ref }, text) => {
    switch (channel) {
      case 'telegram':
        await telegram?.sendMessage(ref, text);
        return;
      case 'discord':
        await discord?.client.send(ref, text);
        return;
      case 'slack': {
        // As `conversationRef` names it: the team, then the chat.
        const [teamId = '', chat = ''] = ref.split(':');
        const install = await slack?.installs.find(teamId);
        if (install) await slack?.api.post(install.botToken, { channel: chat, text });
      }
    }
  };
}
