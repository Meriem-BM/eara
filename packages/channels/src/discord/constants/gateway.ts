export const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';

/** Servers, their messages, direct messages and reactions to them, and what messages say. */
export const INTENTS = (1 << 0) | (1 << 9) | (1 << 12) | (1 << 13) | (1 << 15);

/** Bad token, or intents not allowed: reconnecting can't fix these. */
export const FATAL_CLOSES = new Set([4004, 4010, 4011, 4012, 4013, 4014]);

export const FIRST_WAIT_MS = 2_000;

export const MAX_WAIT_MS = 60_000;

/** Discord greets a new connection at once, so without a hello it's dead. */
export const HELLO_MS = 30_000;

/** Our own close codes: stopped on purpose, or given up on. */
export const STOPPED = 1000;

export const GAVE_UP = 4000;

/** The events handed on, and to which option. */
export const HANDLERS: Partial<Record<string, 'onMessage' | 'onReaction'>> = {
  MESSAGE_CREATE: 'onMessage',
  MESSAGE_REACTION_ADD: 'onReaction',
};

export const OP = {
  dispatch: 0,
  heartbeat: 1,
  identify: 2,
  reconnect: 7,
  invalid: 9,
  hello: 10,
  ack: 11,
};
