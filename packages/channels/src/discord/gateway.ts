import { z } from 'zod';

// Discord's Gateway: one WebSocket the bot keeps open to hear messages. Hello gives
// the heartbeat, and Identify says who we are and what we listen to. A heartbeat Discord
// doesn't acknowledge, or any close, starts a new session after a wait. Messages
// written while it reconnects are missed.

/** The little of a WebSocket the Gateway uses. Node's own WebSocket fits. */
export interface GatewaySocket {
  send(data: string): void;
  close(code?: number): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
}

export interface DiscordGatewayOptions {
  token: string;
  connect(url: string): GatewaySocket;
  /** A message was written where the bot can read it. `botUserId` is the bot's own. */
  onMessage(data: unknown, botUserId: string): Promise<void> | void;
  /** Someone reacted to a message the bot can read. */
  onReaction(data: unknown, botUserId: string): Promise<void> | void;
  log(message: string, fields: Record<string, string | number>): void;
  /** What someone has to look at: Eara no longer hears Discord, or missed something. */
  logError(message: string, fields: Record<string, string | number>): void;
}

const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';

/** Servers, their messages, direct messages and reactions to them, and what messages say. */
export const INTENTS = (1 << 0) | (1 << 9) | (1 << 12) | (1 << 13) | (1 << 15);

/** Bad token, or intents not allowed: reconnecting can't fix these. */
const FATAL_CLOSES = new Set([4004, 4010, 4011, 4012, 4013, 4014]);

const FIRST_WAIT_MS = 2_000;
const MAX_WAIT_MS = 60_000;
/** Discord greets a new connection at once, so without a hello it's dead. */
const HELLO_MS = 30_000;

/** Our own close codes: stopped on purpose, or given up on. */
const STOPPED = 1000;
const GAVE_UP = 4000;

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

/** One connection to Discord, from opening it to its end. */
interface Session {
  /** The close code, once it's over. */
  ended: Promise<number>;
  end(code: number): void;
}

/** Keeps a session open until stopped, and hands on each message and reaction. */
export function runDiscordGateway(options: DiscordGatewayOptions): { stop(): Promise<void> } {
  let stopping = false;
  let current: Session | null = null;
  let waitMs = FIRST_WAIT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wake = () => {};

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      wake = resolve;
      timer = setTimeout(resolve, ms);
    });
  const onReady = () => {
    waitMs = FIRST_WAIT_MS;
  };

  const loop = async () => {
    while (!stopping) {
      current = openSession(options, onReady);
      const code = await current.ended;
      if (stopping) return;
      if (FATAL_CLOSES.has(code)) {
        options.logError('discord gateway refused', { code });
        return;
      }
      options.log('discord gateway closed', { code, retryInMs: waitMs });
      await wait(waitMs);
      waitMs = Math.min(waitMs * 2, MAX_WAIT_MS);
    }
  };
  const running = loop();

  return {
    stop: async () => {
      stopping = true;
      clearTimeout(timer);
      wake();
      current?.end(STOPPED);
      await running;
    },
  };
}

function openSession(options: DiscordGatewayOptions, onReady: () => void): Session {
  const socket = options.connect(GATEWAY_URL);
  let sequence: number | null = null;
  let acknowledged = true;
  let botUserId: string | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let finish: (code: number) => void = () => {};
  const ended = new Promise<number>((resolve) => {
    finish = resolve;
  });

  const over = (code: number) => {
    clearTimeout(greeting);
    clearInterval(heartbeat);
    socket.onmessage = null;
    socket.onclose = null;
    finish(code);
  };
  // Over at once, without waiting for the close: a dead connection never says it closed.
  const end = (code: number) => {
    over(code);
    socket.close(code);
  };
  const greeting = setTimeout(() => end(GAVE_UP), HELLO_MS);

  const send = (op: number, d: unknown) => socket.send(JSON.stringify({ op, d }));
  const beat = () => send(OP.heartbeat, sequence);

  const onHello = (d: unknown) => {
    clearTimeout(greeting);
    clearInterval(heartbeat);
    heartbeat = setInterval(() => {
      // No answer to the last one: the connection is dead even if it looks open.
      if (!acknowledged) return end(GAVE_UP);
      acknowledged = false;
      beat();
    }, Hello.parse(d).heartbeat_interval);
    send(OP.identify, {
      token: options.token,
      intents: INTENTS,
      properties: { os: 'linux', browser: 'eara', device: 'eara' },
    });
  };

  const onEvent = (type: string, d: unknown) => {
    if (type === 'READY') {
      botUserId = Ready.parse(d).user.id;
      onReady();
      options.log('discord gateway ready', {});
      return;
    }
    const handler = HANDLERS[type];
    if (handler === undefined || botUserId === null) return;
    Promise.resolve(options[handler](d, botUserId)).catch((error: unknown) => {
      // It couldn't be queued (the database is down): a new session starts after a wait.
      options.logError('discord event not queued', { error: errorName(error), event: type });
      end(GAVE_UP);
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
        return end(GAVE_UP);
      case OP.dispatch:
        if (typeof t === 'string') onEvent(t, d);
        return;
    }
  };
  socket.onclose = (event) => over(event.code);

  return { ended, end };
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
