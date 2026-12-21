import { z } from 'zod';
import type { DiscordGatewayOptions, GatewaySocket } from '../common/types/discord.ts';

// Discord's Gateway: one WebSocket the bot keeps open to hear messages. Hello gives
// the heartbeat; Identify says who we are and what we listen to. A heartbeat Discord
// doesn't acknowledge, or any close, starts a new session after a wait. Messages
// written while it reconnects are missed.

const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';

/** Servers, their messages, direct messages and reactions to them, and what messages say. */
export const INTENTS = (1 << 0) | (1 << 9) | (1 << 12) | (1 << 13) | (1 << 15);

/** Bad token, or intents not allowed: reconnecting can't fix these. */
const FATAL_CLOSES = new Set([4004, 4010, 4011, 4012, 4013, 4014]);

const FIRST_WAIT_MS = 2_000;
const MAX_WAIT_MS = 60_000;

const Payload = z.object({
  op: z.number(),
  d: z.unknown(),
  s: z.number().nullable().optional(),
  t: z.string().nullable().optional(),
});
const Hello = z.object({ heartbeat_interval: z.number().positive() });
const Ready = z.object({ user: z.object({ id: z.string() }) });

/** The events handed on, and to which option. */
const HANDLERS: Partial<Record<string, 'onMessage' | 'onReaction'>> = {
  MESSAGE_CREATE: 'onMessage',
  MESSAGE_REACTION_ADD: 'onReaction',
};

const OP = { dispatch: 0, heartbeat: 1, identify: 2, reconnect: 7, invalid: 9, hello: 10, ack: 11 };

/** Keeps a session open until stopped; each message written is handed to `onMessage`. */
export function runDiscordGateway(options: DiscordGatewayOptions): { stop(): Promise<void> } {
  let stopping = false;
  let socket: GatewaySocket | null = null;
  let waitMs = FIRST_WAIT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const loop = async () => {
    while (!stopping) {
      const code = await session(
        options,
        (open) => {
          socket = open;
        },
        () => {
          waitMs = FIRST_WAIT_MS;
        },
      );
      socket = null;
      if (stopping) return;
      if (FATAL_CLOSES.has(code)) {
        options.log('discord gateway refused', { code });
        return;
      }
      options.log('discord gateway closed', { code, retryInMs: waitMs });
      await new Promise<void>((resolve) => {
        timer = setTimeout(resolve, waitMs);
      });
      waitMs = Math.min(waitMs * 2, MAX_WAIT_MS);
    }
  };
  const running = loop();

  return {
    stop: async () => {
      stopping = true;
      clearTimeout(timer);
      socket?.close(1000);
      await running;
    },
  };
}

/** One session; resolves with the close code. */
function session(
  options: DiscordGatewayOptions,
  opened: (socket: GatewaySocket) => void,
  ready: () => void,
): Promise<number> {
  return new Promise((resolve) => {
    const socket = options.connect(GATEWAY_URL);
    opened(socket);
    let sequence: number | null = null;
    let acknowledged = true;
    let botUserId: string | null = null;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const send = (op: number, d: unknown) => socket.send(JSON.stringify({ op, d }));
    const beat = () => send(OP.heartbeat, sequence);

    const onHello = (d: unknown) => {
      const interval = Hello.parse(d).heartbeat_interval;
      heartbeat = setInterval(() => {
        // No answer to the last one: the connection is dead even if it looks open.
        if (!acknowledged) return socket.close(4000);
        acknowledged = false;
        beat();
      }, interval);
      send(OP.identify, {
        token: options.token,
        intents: INTENTS,
        properties: { os: 'linux', browser: 'eara', device: 'eara' },
      });
    };
    const onDispatch = (type: string, d: unknown) => {
      if (type === 'READY') {
        botUserId = Ready.parse(d).user.id;
        ready();
        options.log('discord gateway ready', {});
        return;
      }
      const handler = HANDLERS[type];
      if (handler === undefined || botUserId === null) return;
      Promise.resolve(options[handler](d, botUserId)).catch((error: unknown) => {
        // An event that can't be queued (the database is down) ends the session; the
        // next one starts after a wait.
        options.log('discord event not queued', { error: errorName(error), event: type });
        socket.close(4000);
      });
    };

    socket.onmessage = (event) => {
      const payload = Payload.safeParse(parseJson(String(event.data)));
      if (!payload.success) return;
      const { op, d, s, t } = payload.data;
      if (typeof s === 'number') sequence = s;
      switch (op) {
        case OP.hello:
          return onHello(d);
        case OP.ack:
          acknowledged = true;
          return;
        case OP.heartbeat:
          return beat();
        case OP.reconnect:
        case OP.invalid:
          return socket.close(4000);
        case OP.dispatch:
          if (typeof t === 'string') onDispatch(t, d);
          return;
      }
    };
    socket.onclose = (event) => {
      clearInterval(heartbeat);
      resolve(event.code);
    };
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const errorName = (error: unknown): string =>
  error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unexpected';
