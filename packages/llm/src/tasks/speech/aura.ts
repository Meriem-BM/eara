import type { Speaker, SpeechStream } from '@eara/core';
import { type Connect, connectWebSocket, type Socket } from './socket.ts';

export interface AuraOptions {
  apiKey: string;
  /** An Aura-2 voice (aura-2-andromeda-en) or a Flux TTS one (flux-hannah-en). */
  voice: string;
  connect?: Connect;
}

const RECONNECT_DELAY_MS = 50;

/**
 * Deepgram Aura-2 or Flux TTS over one socket kept open for the meeting. Deepgram closes an idle
 * socket; it reopens at once, and what is said meanwhile waits and goes out when it is
 * open again, so no words are lost.
 */
export function createAuraSpeaker(
  options: AuraOptions,
  onAudio: (pcm: Uint8Array) => void,
): SpeechStream {
  const connect = options.connect ?? connectWebSocket;
  // Flux voices are served only on v2, where a stop is an Interrupt; the rest is the same.
  const flux = options.voice.startsWith('flux-');
  const url = `wss://api.deepgram.com/${flux ? 'v2' : 'v1'}/speak?${new URLSearchParams({
    model: options.voice,
    encoding: 'linear16',
    sample_rate: '16000',
  })}`;
  let socket: Socket;
  let open = false;
  let closed = false;
  let waiting: string[] = [];

  const reconnect = () => {
    open = false;
    socket = connect(
      url,
      { Authorization: `Token ${options.apiKey}` },
      {
        onOpen: () => {
          open = true;
          for (const message of waiting) socket.send(message);
          waiting = [];
        },
        onMessage: (data) => {
          if (typeof data !== 'string') onAudio(data);
        },
        onClose: () => {
          open = false;
          if (!closed) setTimeout(reconnect, RECONNECT_DELAY_MS);
        },
      },
    );
  };
  reconnect();

  const send = (message: object) => {
    const text = JSON.stringify(message);
    if (open) socket.send(text);
    else waiting.push(text);
  };
  return {
    say: (text) => send({ type: 'Speak', text }),
    flush: () => send({ type: 'Flush' }),
    clear: () => {
      // Nothing held back should be spoken after a stop.
      waiting = [];
      send({ type: flux ? 'Interrupt' : 'Clear' });
    },
    close: () => {
      closed = true;
      socket.close();
    },
  };
}

export const auraSpeaker = (options: AuraOptions): Speaker => ({
  open: (onAudio) => createAuraSpeaker(options, onAudio),
});
