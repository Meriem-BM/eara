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

/** What was sent: the words, or the kind of message. */
const texts = (sent: string[] = []) =>
  sent.map((message) => JSON.parse(message).text ?? JSON.parse(message).type);

describe('live speaker', () => {
  it('holds what is said while connecting and sends it once open', () => {
    const fake = fakeConnect();
    const speaker = createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(
      () => {},
      () => {},
    );
    speaker.say('One sec.');
    fake.sockets[0]?.handlers.onOpen();
    expect(types(fake.sockets[0]?.sent ?? [])).toEqual(['Speak', 'Flush']);
  });

  it('drops what is still held when told to stop, and reconnects when dropped', () => {
    vi.useFakeTimers();
    const fake = fakeConnect();
    const speaker = createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(
      () => {},
      () => {},
    );
    fake.sockets[0]?.handlers.onOpen();
    fake.sockets[0]?.handlers.onClose();
    vi.runAllTimers();
    speaker.say('The old answer.');
    speaker.clear();
    speaker.say('The new answer.');
    fake.sockets[1]?.handlers.onOpen();
    expect(texts(fake.sockets[1]?.sent)).toEqual(['The new answer.', 'Flush']);
    vi.useRealTimers();
  });

  describe.each([
    ['flux-hannah-en', '/v2/speak', 'SpeechMetadata', 'Interrupt', 'SpeechInterrupted'],
    ['aura-2-andromeda-en', '/v1/speak', 'Flushed', 'Clear', 'Cleared'],
  ])('with %s', (voice, path, ended, stop, stopped) => {
    function speaking() {
      const fake = fakeConnect();
      const got: (string | Uint8Array)[] = [];
      const speaker = createSpeaker({ apiKey: 'k', voice, connect: fake.connect }).open(
        (sound) => got.push(sound),
        () => got.push('spoken'),
      );
      const socket = fake.sockets[0];
      socket?.handlers.onOpen();
      const receive = (type: string) => socket?.handlers.onMessage(JSON.stringify({ type }));
      const sound = (byte: number) => socket?.handlers.onMessage(new Uint8Array([byte]));
      return { url: socket?.url ?? '', sent: socket?.sent, speaker, got, receive, sound };
    }

    it('says one thing at a time, and when all sound of each has come', () => {
      const { url, sent, speaker, got, receive, sound } = speaking();
      expect(new URL(url).pathname).toBe(path);
      speaker.say('One.');
      speaker.say('Two.');
      expect(texts(sent)).toEqual(['One.', 'Flush']);
      sound(1);
      receive(ended);
      expect(texts(sent)).toEqual(['One.', 'Flush', 'Two.', 'Flush']);
      expect(got).toEqual([new Uint8Array([1]), 'spoken']);
    });

    it('lets nothing through of what it was told to stop', () => {
      const { sent, speaker, got, receive, sound } = speaking();
      speaker.say('The old answer.');
      speaker.say('More of it.');
      speaker.clear();
      speaker.say('The new answer.');
      sound(1);
      expect(texts(sent)).toEqual(['The old answer.', 'Flush', stop]);
      receive(stopped);
      expect(texts(sent).slice(3)).toEqual(['The new answer.', 'Flush']);
      sound(2);
      receive(ended);
      expect(got).toEqual([new Uint8Array([2]), 'spoken']);
    });

    it('goes on when nobody confirms the stop', () => {
      vi.useFakeTimers();
      const { sent, speaker } = speaking();
      speaker.say('The old answer.');
      speaker.clear();
      speaker.say('The new answer.');
      vi.advanceTimersByTime(1_000);
      expect(texts(sent).slice(3)).toEqual(['The new answer.', 'Flush']);
      vi.useRealTimers();
    });
  });

  it.each(['aura-2-andromeda-en', 'flux-hannah-en'])(
    'keeps its words out of training: %s',
    (voice) => {
      const fake = fakeConnect();
      createSpeaker({ apiKey: 'k', voice, connect: fake.connect }).open(
        () => {},
        () => {},
      );
      expect(new URL(fake.sockets[0]?.url ?? '').searchParams.get('mip_opt_out')).toBe('true');
    },
  );

  it('opens nothing more once the meeting has ended', () => {
    vi.useFakeTimers();
    const fake = fakeConnect();
    const speaker = createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(
      () => {},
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
    createSpeaker({ apiKey: 'k', voice: 'v', connect: fake.connect }).open(
      () => {},
      () => {},
    );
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
