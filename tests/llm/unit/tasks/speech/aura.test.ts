import { createAuraSpeaker } from '@llm/tasks/speech/aura.ts';
import type { SocketHandlers } from '@llm/tasks/speech/socket.ts';
import { describe, expect, it, vi } from 'vitest';

/** One fake connection per connect, opened by the test. */
function fakeConnect() {
  const sockets: Array<{ url: string; handlers: SocketHandlers; sent: string[] }> = [];
  const connect = (url: string, _headers: Record<string, string>, handlers: SocketHandlers) => {
    const socket = { url, handlers, sent: [] as string[] };
    sockets.push(socket);
    return { send: (text: string) => socket.sent.push(text), close: () => {} };
  };
  return { sockets, connect };
}
const types = (sent: string[]) => sent.map((text) => JSON.parse(text).type);

describe('aura speaker', () => {
  it('holds what is said while connecting and sends it once open', () => {
    const fake = fakeConnect();
    const speaker = createAuraSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }, () => {});
    speaker.say('One sec.');
    speaker.flush();
    fake.sockets[0]?.handlers.onOpen();
    expect(types(fake.sockets[0]?.sent ?? [])).toEqual(['Speak', 'Flush']);
  });

  it('drops what is still held when told to stop, and reconnects when dropped', () => {
    vi.useFakeTimers();
    const fake = fakeConnect();
    const speaker = createAuraSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }, () => {});
    fake.sockets[0]?.handlers.onOpen();
    fake.sockets[0]?.handlers.onClose();
    vi.runAllTimers();
    speaker.say('The old answer.');
    speaker.clear();
    speaker.say('The new answer.');
    fake.sockets[1]?.handlers.onOpen();
    expect(
      fake.sockets[1]?.sent.map((text) => JSON.parse(text).text ?? JSON.parse(text).type),
    ).toEqual(['Clear', 'The new answer.']);
    vi.useRealTimers();
  });

  it('speaks a Flux voice on its own endpoint, where a stop is an Interrupt', () => {
    const fake = fakeConnect();
    const speaker = createAuraSpeaker(
      { apiKey: 'k', voice: 'flux-hannah-en', connect: fake.connect },
      () => {},
    );
    fake.sockets[0]?.handlers.onOpen();
    speaker.clear();
    expect(fake.sockets[0]?.url).toMatch(
      /^wss:\/\/api\.deepgram\.com\/v2\/speak\?model=flux-hannah-en&/,
    );
    expect(types(fake.sockets[0]?.sent ?? [])).toEqual(['Interrupt']);
  });
});
