import type { LiveTranscriber, LiveTranscription, Turn } from '@eara/core';
import { z } from 'zod';
import { deepgramAuth, deepgramUrl } from './deepgram.ts';
import { connectWebSocket, createReconnectWait } from './socket.ts';
import type { Connect, Socket } from './types/socket.ts';

interface TranscriberOptions {
  apiKey: string;
  /** A Deepgram Flux model, like flux-general-en. */
  model: string;
  connect?: Connect;
}

/** Five seconds of audio at 16 kHz. Older words are too late to answer. */
const MAX_WAITING_BYTES = 160_000;

const TurnInfo = z.object({
  type: z.literal('TurnInfo'),
  event: z.enum(['StartOfTurn', 'Update', 'EagerEndOfTurn', 'TurnResumed', 'EndOfTurn']),
  transcript: z.string(),
});

export const createTranscriber = (options: TranscriberOptions): LiveTranscriber => ({
  open: (keyterms, onTurn) => openTranscription(options, keyterms, onTurn),
});

/**
 * Speech to text, and when each person has finished. It connects when the first audio comes,
 * because Deepgram closes a connection that gets none, and again whenever it drops.
 */
function openTranscription(
  { apiKey, model, connect = connectWebSocket }: TranscriberOptions,
  initialKeyterms: readonly string[],
  onTurn: (turn: Turn) => void,
): LiveTranscription {
  const wait = createReconnectWait();

  let keyterms = [...new Set(initialKeyterms)];
  let socket: Socket | null = null;
  let isOpen = false;
  let isEnded = false;
  let connectAgainAt = 0;
  /** What was said while there was no connection. */
  let waiting: Uint8Array[] = [];
  let waitingBytes = 0;

  const keep = (pcm: Uint8Array) => {
    waiting.push(pcm);
    waitingBytes += pcm.length;
    while (waitingBytes > MAX_WAITING_BYTES) waitingBytes -= waiting.shift()?.length ?? 0;
  };

  const sendKeyterms = () => socket?.send(JSON.stringify({ type: 'Configure', keyterms }));

  const start = () => {
    const inUrl = keyterms;
    return connect(transcriptionUrl(model, keyterms), deepgramAuth(apiKey), {
      onOpen: () => {
        isOpen = true;
        wait.reset();
        // Someone may have joined while we were connecting.
        if (keyterms !== inUrl) sendKeyterms();
        for (const pcm of waiting) socket?.send(pcm);
        waiting = [];
        waitingBytes = 0;
      },
      onMessage: (data) => {
        if (typeof data !== 'string') return;
        const parsed = TurnInfo.safeParse(JSON.parse(data));
        if (!parsed.success) return;
        const { event, transcript } = parsed.data;
        onTurn({ event, transcript });
      },
      onClose: () => {
        isOpen = false;
        socket = null;
        connectAgainAt = Date.now() + wait.next();
      },
    });
  };

  return {
    send: (pcm) => {
      if (isEnded) return;
      if (!isOpen) keep(pcm);
      if (socket === null && Date.now() < connectAgainAt) return;
      socket ??= start();
      if (isOpen) socket.send(pcm);
    },
    setKeyterms: (terms) => {
      keyterms = [...new Set(terms)];
      if (isOpen) sendKeyterms();
    },
    close: () => {
      isEnded = true;
      socket?.close();
    },
  };
}

function transcriptionUrl(model: string, keyterms: readonly string[]): string {
  const url = deepgramUrl('/v2/listen', {
    model,
    // Measured on calls: early enough to start an answer, late enough to be right.
    eager_eot_threshold: '0.4',
    eot_threshold: '0.7',
  });
  for (const term of keyterms) url.searchParams.append('keyterm', term);
  return url.href;
}
