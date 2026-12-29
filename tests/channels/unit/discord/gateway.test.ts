import { INTENTS } from '@channels/discord/constants/gateway.ts';
import { runDiscordGateway } from '@channels/discord/gateway.ts';
import type { GatewaySocket } from '@channels/discord/types/gateway.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** A socket the test plays Discord on: what the bot sent, and a way to answer. */
function fakeSocket() {
  const sent: unknown[] = [];
  const socket: GatewaySocket & { receive(payload: object): void } = {
    send: (data) => sent.push(JSON.parse(data)),
    close: (code = 1000) => socket.onclose?.({ code }),
    onmessage: null,
    onclose: null,
    receive: (payload) => socket.onmessage?.({ data: JSON.stringify(payload) }),
  };
  return { socket, sent };
}

describe('runDiscordGateway', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('identifies after Hello, and hands on messages once ready, with the bot’s own id', async () => {
    const { socket, sent } = fakeSocket();
    const heard: Array<[unknown, string]> = [];
    const gateway = runDiscordGateway({
      token: 'bot-token',
      connect: () => socket,
      onMessage: (data, botUserId) => {
        heard.push([data, botUserId]);
      },
      onReaction: () => {},
      log: () => {},
      logError: () => {},
    });

    socket.receive({ op: 10, d: { heartbeat_interval: 45_000 } });
    expect(sent).toEqual([
      { op: 2, d: { token: 'bot-token', intents: INTENTS, properties: expect.any(Object) } },
    ]);
    socket.receive({ op: 0, t: 'MESSAGE_CREATE', s: 1, d: { id: 'early' } });
    socket.receive({ op: 0, t: 'READY', s: 2, d: { user: { id: 'bot-1' } } });
    socket.receive({ op: 0, t: 'MESSAGE_CREATE', s: 3, d: { id: 'm1' } });
    expect(heard).toEqual([[{ id: 'm1' }, 'bot-1']]);

    socket.receive({ op: 1, d: null });
    expect(sent.at(-1)).toEqual({ op: 1, d: 3 });
    await gateway.stop();
  });

  it('hands on reactions too, once ready', async () => {
    const { socket } = fakeSocket();
    const reactions: Array<[unknown, string]> = [];
    const gateway = runDiscordGateway({
      token: 'bot-token',
      connect: () => socket,
      onMessage: () => {},
      onReaction: (data, botUserId) => {
        reactions.push([data, botUserId]);
      },
      log: () => {},
      logError: () => {},
    });

    socket.receive({ op: 10, d: { heartbeat_interval: 45_000 } });
    socket.receive({ op: 0, t: 'READY', s: 1, d: { user: { id: 'bot-1' } } });
    socket.receive({ op: 0, t: 'MESSAGE_REACTION_ADD', s: 2, d: { message_id: 'm1' } });

    expect(reactions).toEqual([[{ message_id: 'm1' }, 'bot-1']]);
    await gateway.stop();
  });

  it('stops for good when Discord refuses the token', async () => {
    const { socket } = fakeSocket();
    let connections = 0;
    const errors: string[] = [];
    const gateway = runDiscordGateway({
      token: 'wrong',
      connect: () => {
        connections += 1;
        return socket;
      },
      onMessage: () => {},
      onReaction: () => {},
      log: () => {},
      logError: (message) => errors.push(message),
    });
    socket.close(4004);
    await vi.waitFor(() => expect(errors).toEqual(['discord gateway refused']));
    await gateway.stop();
    expect(connections).toBe(1);
  });

  it('connects again after the connection drops', async () => {
    vi.useFakeTimers();
    let connections = 0;
    const { socket } = fakeSocket();
    // Like a real WebSocket, which refuses to be closed with the code of a dropped connection.
    socket.close = (code = 1000) => {
      if (code !== 1000 && code < 3000) throw new Error('invalid code');
    };
    const gateway = runDiscordGateway({
      token: 'bot-token',
      connect: () => {
        connections += 1;
        return socket;
      },
      onMessage: () => {},
      onReaction: () => {},
      log: () => {},
      logError: () => {},
    });

    socket.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(connections).toBe(2);
    await gateway.stop();
  });

  it('connects again when the connection dies without closing', async () => {
    vi.useFakeTimers();
    const sockets: Array<ReturnType<typeof fakeSocket>['socket']> = [];
    const gateway = runDiscordGateway({
      token: 'bot-token',
      connect: () => {
        const { socket } = fakeSocket();
        // A dead connection never says it closed.
        socket.close = () => {};
        sockets.push(socket);
        return socket;
      },
      onMessage: () => {},
      onReaction: () => {},
      log: () => {},
      logError: () => {},
    });

    sockets[0]?.receive({ op: 10, d: { heartbeat_interval: 1_000 } });
    // Two heartbeats without an answer, then the wait before a new session.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sockets).toHaveLength(2);

    // This one never even says hello.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets.length).toBeGreaterThan(2);
    await gateway.stop();
  });
});
