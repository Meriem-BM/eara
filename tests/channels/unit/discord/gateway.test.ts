import type { GatewaySocket } from '@channels/common/types/discord.ts';
import { INTENTS, runDiscordGateway } from '@channels/discord/gateway.ts';
import { describe, expect, it } from 'vitest';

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
    const gateway = runDiscordGateway({
      token: 'wrong',
      connect: () => {
        connections += 1;
        return socket;
      },
      onMessage: () => {},
      onReaction: () => {},
      log: () => {},
    });
    socket.close(4004);
    await gateway.stop();
    expect(connections).toBe(1);
  });
});
