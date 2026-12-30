import type { Speaker, SpeechStream } from '@eara/core';
import { z } from 'zod';
import { deepgramAuth, deepgramUrl } from './deepgram.ts';
import { connectWebSocket, createReconnectWait } from './socket.ts';
import type { Connect, Socket } from './types/socket.ts';

interface SpeakerOptions {
  apiKey: string;
  /** A Deepgram voice: an Aura one (aura-2-andromeda-en) or a Flux one (flux-hannah-en). */
  voice: string;
  connect?: Connect;
}

/** The older voices are on v1, the Flux ones on v2, and they name the same things differently. */
const AURA = { path: '/v1/speak', spoken: 'Flushed', stop: 'Clear', stopped: 'Cleared' };
const FLUX = {
  path: '/v2/speak',
  spoken: 'SpeechMetadata',
  stop: 'Interrupt',
  stopped: 'SpeechInterrupted',
};

/** Longer than any answer to a stop takes. Without one, it would never speak again. */
const STOPPED_WITHIN_MS = 1_000;

const ServerMessage = z.looseObject({ type: z.string() });

export const createSpeaker = (options: SpeakerOptions): Speaker => ({
  open: (onAudio, onSpoken) => openSpeech(options, onAudio, onSpoken),
});

/**
 * Text to speech over one connection, kept open for the whole meeting. Deepgram closes it when
 * nobody speaks for a while, so it opens again, and what was said meanwhile waits.
 *
 * It gets one text at a time. A stop only reaches the one being spoken, and sound has no name on it,
 * so this is how we know which text it belongs to.
 */
function openSpeech(
  { apiKey, voice, connect = connectWebSocket }: SpeakerOptions,
  onAudio: (pcm: Uint8Array) => void,
  onSpoken: () => void,
): SpeechStream {
  const api = voice.startsWith('flux-') ? FLUX : AURA;
  const url = deepgramUrl(api.path, { model: voice }).href;
  const wait = createReconnectWait();

  let socket: Socket;
  let isOpen = false;
  let isEnded = false;
  let waiting: string[] = [];
  let state: 'idle' | 'speaking' | 'stopping' = 'idle';
  let reconnecting: NodeJS.Timeout | undefined;
  let stopTimer: NodeJS.Timeout | undefined;

  const start = () => {
    socket = connect(url, deepgramAuth(apiKey), {
      onOpen: () => {
        isOpen = true;
        wait.reset();
        speakNext();
      },
      onMessage: (data) => {
        if (typeof data === 'string') onEvent(data);
        else if (state === 'speaking') onAudio(data);
      },
      onClose: () => {
        isOpen = false;
        becomeIdle();
        if (!isEnded) reconnecting = setTimeout(start, wait.next());
      },
    });
  };

  function onEvent(data: string) {
    const type = ServerMessage.safeParse(JSON.parse(data)).data?.type;
    const isStopped = type === api.stopped && state === 'stopping';
    if (type !== api.spoken && !isStopped) return;
    const isSpoken = state === 'speaking';
    becomeIdle();
    if (isSpoken) onSpoken();
    speakNext();
  }

  function becomeIdle() {
    clearTimeout(stopTimer);
    state = 'idle';
  }

  function speakNext() {
    if (!isOpen || state !== 'idle') return;
    const text = waiting.shift();
    if (text === undefined) return;
    state = 'speaking';
    send({ type: 'Speak', text });
    send({ type: 'Flush' });
  }

  const send = (message: object) => socket.send(JSON.stringify(message));

  start();

  return {
    say: (text) => {
      waiting.push(text);
      speakNext();
    },
    clear: () => {
      // Words still waiting shouldn't be spoken after a stop.
      waiting = [];
      if (state !== 'speaking') return;
      state = 'stopping';
      send({ type: api.stop });
      stopTimer = setTimeout(() => {
        becomeIdle();
        speakNext();
      }, STOPPED_WITHIN_MS);
    },
    close: () => {
      isEnded = true;
      clearTimeout(reconnecting);
      clearTimeout(stopTimer);
      socket.close();
    },
  };
}
