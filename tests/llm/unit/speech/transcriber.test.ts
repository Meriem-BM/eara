import { createTranscriber } from '@llm/speech/transcriber.ts';
import type { SocketHandlers } from '@llm/speech/types/socket.ts';
import { describe, expect, it, vi } from 'vitest';

const AUDIO = new Uint8Array(2);

/** A transcription on fake connections, each opened or closed by the test. */
function transcribe(keyterms: string[]) {
  const sockets: Array<{
    url: string;
    handlers: SocketHandlers;
    sent: Array<string | Uint8Array>;
  }> = [];
  const transcription = createTranscriber({
    apiKey: 'k',
    model: 'flux-general-en',
    connect: (url, _headers, handlers) => {
      const socket = { url, handlers, sent: [] as Array<string | Uint8Array> };
      sockets.push(socket);
      return { send: (data) => socket.sent.push(data), close: () => {} };
    },
  }).open(keyterms, () => {});
  return { sockets, transcription };
}

describe('live transcriber', () => {
  it('keeps the meeting out of training', () => {
    const { sockets, transcription } = transcribe([]);
    transcription.send(AUDIO);
    expect(new URL(sockets[0]?.url ?? '').searchParams.get('mip_opt_out')).toBe('true');
  });

  it('passes on names that arrive while it is still connecting', () => {
    const { sockets, transcription } = transcribe(['Eara']);
    transcription.send(AUDIO);
    transcription.setKeyterms(['Eara', 'Fernway']);
    sockets[0]?.handlers.onOpen();
    expect(sockets[0]?.sent).toEqual([
      JSON.stringify({ type: 'Configure', keyterms: ['Eara', 'Fernway'] }),
      AUDIO,
    ]);
  });

  it('keeps what is said while it connects', () => {
    const { sockets, transcription } = transcribe([]);
    transcription.send(AUDIO);
    transcription.send(AUDIO);
    sockets[0]?.handlers.onOpen();
    expect(sockets[0]?.sent).toEqual([AUDIO, AUDIO]);
  });

  it('waits longer each time it is refused', () => {
    vi.useFakeTimers();
    const { sockets, transcription } = transcribe([]);
    let refused = 0;
    for (let passed = 0; passed < 10_000; passed += 20) {
      transcription.send(AUDIO);
      if (refused < sockets.length) sockets.at(-1)?.handlers.onClose();
      refused = sockets.length;
      vi.advanceTimersByTime(20);
    }
    expect(sockets.length).toBeLessThan(12);
    vi.useRealTimers();
  });
});
