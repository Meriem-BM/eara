import type { Speaker, SpeechStream } from '@eara/core';
import { type Connect, connectWebSocket, createReconnectWait, type Socket } from './socket.ts';

export interface SpeakerOptions {
  apiKey: string;
  /** A Deepgram voice: an Aura one (aura-2-andromeda-en) or a Flux one (flux-hannah-en). */
  voice: string;
  connect?: Connect;
}

export const createSpeaker = (options: SpeakerOptions): Speaker => ({
  open: (onAudio) => openSpeech(options, onAudio),
});

/**
 * Text to speech over one connection, kept open for the whole meeting. Deepgram closes it when
 * nobody speaks for a while, so it opens again, and what was said meanwhile waits.
 */
function openSpeech(
  { apiKey, voice, connect = connectWebSocket }: SpeakerOptions,
  onAudio: (pcm: Uint8Array) => void,
): SpeechStream {
  const isFlux = voice.startsWith('flux-');
  const url = speechUrl(voice, isFlux);
  const wait = createReconnectWait();

  let socket: Socket;
  let isOpen = false;
  let isEnded = false;
  let waiting: string[] = [];
  let reconnecting: NodeJS.Timeout | undefined;

  const start = () => {
    socket = connect(
      url,
      { Authorization: `Token ${apiKey}` },
      {
        onOpen: () => {
          isOpen = true;
          wait.reset();
          for (const message of waiting) socket.send(message);
          waiting = [];
        },
        onMessage: (data) => {
          if (typeof data !== 'string') onAudio(data);
        },
        onClose: () => {
          isOpen = false;
          if (!isEnded) reconnecting = setTimeout(start, wait.next());
        },
      },
    );
  };

  const send = (message: object) => {
    const text = JSON.stringify(message);
    if (isOpen) socket.send(text);
    else waiting.push(text);
  };

  start();

  return {
    say: (text) => send({ type: 'Speak', text }),
    flush: () => send({ type: 'Flush' }),
    clear: () => {
      // Words still waiting shouldn't be spoken after a stop.
      waiting = [];
      send({ type: isFlux ? 'Interrupt' : 'Clear' });
    },
    close: () => {
      isEnded = true;
      clearTimeout(reconnecting);
      socket.close();
    },
  };
}

/** Flux voices are only on v2. */
function speechUrl(voice: string, isFlux: boolean): string {
  const query = new URLSearchParams({
    model: voice,
    encoding: 'linear16',
    sample_rate: '16000',
  });
  return `wss://api.deepgram.com/${isFlux ? 'v2' : 'v1'}/speak?${query}`;
}
