import {
  FATAL_CLOSES,
  FIRST_WAIT_MS,
  GATEWAY_URL,
  GAVE_UP,
  HANDLERS,
  HELLO_MS,
  INTENTS,
  MAX_WAIT_MS,
  OP,
  STOPPED,
} from './constants/gateway.ts';
import { Hello, Payload, Ready } from './schemas/gateway.ts';
import type { DiscordGatewayOptions, Session } from './types/gateway.ts';

// Discord's Gateway: the WebSocket the bot keeps open to hear messages. A missed heartbeat, or any
// close, starts a new session after a wait. Messages written in between are missed.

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
