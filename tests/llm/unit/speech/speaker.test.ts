import { createSpeaker } from '@llm/speech/speaker.ts';
import type { SocketHandlers } from '@llm/speech/types/socket.ts';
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

describe('live speaker', () => {
  it('holds what is said while connecting and sends it once open', () => {
    const fake = fakeConnect();
    const speaker = createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(
      () => {},
    );
    speaker.say('One sec.');
    speaker.flush();
    fake.sockets[0]?.handlers.onOpen();
    expect(types(fake.sockets[0]?.sent ?? [])).toEqual(['Speak', 'Flush']);
  });

  it('drops what is still held when told to stop, and reconnects when dropped', () => {
    vi.useFakeTimers();
    const fake = fakeConnect();
    const speaker = createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(
      () => {},
    );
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
    const speaker = createSpeaker({
      apiKey: 'k',
      voice: 'flux-hannah-en',
      connect: fake.connect,
    }).open(() => {});
    fake.sockets[0]?.handlers.onOpen();
    speaker.clear();
    expect(fake.sockets[0]?.url).toMatch(
      /^wss:\/\/api\.deepgram\.com\/v2\/speak\?model=flux-hannah-en&/,
    );
    expect(types(fake.sockets[0]?.sent ?? [])).toEqual(['Interrupt']);
  });

  it.each(['aura-2-andromeda-en', 'flux-hannah-en'])(
    'keeps its words out of training: %s',
    (voice) => {
      const fake = fakeConnect();
      createSpeaker({ apiKey: 'k', voice, connect: fake.connect }).open(() => {});
      expect(new URL(fake.sockets[0]?.url ?? '').searchParams.get('mip_opt_out')).toBe('true');
    },
  );

  it('opens nothing more once the meeting has ended', () => {
    vi.useFakeTimers();
    const fake = fakeConnect();
    const speaker = createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(
      () => {},
    );
    fake.sockets[0]?.handlers.onOpen();
    fake.sockets[0]?.handlers.onClose();
    speaker.close();
    vi.runAllTimers();
    expect(fake.sockets).toHaveLength(1);
    vi.useRealTimers();
  });

  it('waits longer each time it is refused, and starts over once it connects', () => {
    vi.useFakeTimers();
    const fake = fakeConnect();
    createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(() => {});
    const refuseFor = (ms: number) => {
      let refused = 0;
      for (let passed = 0; passed < ms; passed += 10) {
        if (refused < fake.sockets.length) {
          fake.sockets.at(-1)?.handlers.onClose();
          refused = fake.sockets.length;
        }
        vi.advanceTimersByTime(10);
      }
      return refused;
    };
    expect(refuseFor(10_000)).toBeLessThan(12);

    vi.advanceTimersByTime(10_000);
    fake.sockets.at(-1)?.handlers.onOpen();
    fake.sockets.at(-1)?.handlers.onClose();
    const before = fake.sockets.length;
    vi.advanceTimersByTime(50);
    expect(fake.sockets).toHaveLength(before + 1);
    vi.useRealTimers();
  });
});
