import {
  createDiscordClient,
  type DiscordClient,
  discordMessageOf,
  discordReactionOf,
  type GatewaySocket,
  runDiscordGateway,
} from '@eara/channels';
import { logError, logInfo } from '@eara/config';
import type { Clock, JobQueue } from '@eara/core';
import type { WorkerEnv } from '../config/env.ts';

/** Writes as the Discord bot. Null until its token (and the link secret) are set. */
export function connectDiscord(
  env: WorkerEnv,
): { client: DiscordClient; linkSecret: string } | null {
  const { DISCORD_BOT_TOKEN: token, CHANNEL_LINK_SECRET: linkSecret } = env;
  if (!token || !linkSecret) return null;
  return { client: createDiscordClient({ token, fetch }), linkSecret };
}

/** Listens on the Gateway and queues each message someone writes, once. */
export function listenToDiscord(token: string, deps: { jobs: JobQueue; clock: Clock }) {
  return runDiscordGateway({
    token,
    connect: openSocket,
    onMessage: async (data, botUserId) => {
      const message = discordMessageOf(data, botUserId);
      if (message === null) return;
      await deps.jobs.enqueue(
        {
          kind: 'discord_message',
          dedupeKey: message.messageId,
          workspaceId: null,
          payload: message,
        },
        deps.clock.now(),
      );
    },
    onReaction: async (data, botUserId) => {
      const reaction = discordReactionOf(data, botUserId);
      if (reaction === null) return;
      const now = deps.clock.now();
      await deps.jobs.enqueue(
        {
          kind: 'reply_reaction',
          // The Gateway hands each event on once and gives it no id: when it came is enough.
          dedupeKey: `${reaction.ref}:${now.toISOString()}`,
          workspaceId: null,
          payload: reaction,
        },
        now,
      );
    },
    log: logInfo,
    logError,
  });
}

/** Node's own WebSocket, seen through the little the Gateway uses. */
function openSocket(url: string): GatewaySocket {
  const ws = new WebSocket(url);
  const socket: GatewaySocket = {
    send: (data) => ws.send(data),
    close: (code) => ws.close(code),
    onmessage: null,
    onclose: null,
  };
  ws.onmessage = (event) => socket.onmessage?.({ data: event.data });
  ws.onclose = (event) => socket.onclose?.({ code: event.code });
  return socket;
}
