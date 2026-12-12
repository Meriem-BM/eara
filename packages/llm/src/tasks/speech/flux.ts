import type { LiveTranscriber, LiveTranscription, Turn } from '@eara/core';
import { z } from 'zod';
import { type Connect, connectWebSocket, type Socket } from './socket.ts';

export interface FluxOptions {
  apiKey: string;
  /** e.g. flux-general-en */
  model: string;
  connect?: Connect;
}

const TurnInfo = z.object({
  type: z.literal('TurnInfo'),
  event: z.enum(['StartOfTurn', 'Update', 'EagerEndOfTurn', 'TurnResumed', 'EndOfTurn']),
  transcript: z.string(),
});

/**
 * Deepgram Flux: transcript and end of turn. Connects on the first audio (Flux closes a
 * socket that gets none) and reconnects whenever it drops.
 */
export function openFlux(
  options: FluxOptions,
  initialKeyterms: readonly string[],
  onTurn: (turn: Turn) => void,
): LiveTranscription {
  const connect = options.connect ?? connectWebSocket;
  let keyterms = [...new Set(initialKeyterms)];
  let socket: Socket | null = null;
  let open = false;
  let closed = false;

  const url = () => {
    const query = new URLSearchParams({
      model: options.model,
      encoding: 'linear16',
      sample_rate: '16000',
      // Measured on calls: early enough to start an answer, late enough to be right.
      eager_eot_threshold: '0.4',
      eot_threshold: '0.7',
    });
    for (const term of keyterms) query.append('keyterm', term);
    return `wss://api.deepgram.com/v2/listen?${query}`;
  };
  const start = () =>
    connect(
      url(),
      { Authorization: `Token ${options.apiKey}` },
      {
        onOpen: () => {
          open = true;
        },
        onMessage: (data) => {
          if (typeof data !== 'string') return;
          const parsed = TurnInfo.safeParse(JSON.parse(data));
          if (parsed.success)
            onTurn({ event: parsed.data.event, transcript: parsed.data.transcript });
        },
        onClose: () => {
          open = false;
          socket = null;
        },
      },
    );

  return {
    send: (pcm) => {
      if (closed) return;
      socket ??= start();
      if (open) socket.send(pcm);
    },
    setKeyterms: (terms) => {
      keyterms = [...new Set(terms)];
      if (open) socket?.send(JSON.stringify({ type: 'Configure', keyterms }));
    },
    close: () => {
      closed = true;
      socket?.close();
    },
  };
}

export const fluxTranscriber = (options: FluxOptions): LiveTranscriber => ({
  open: (keyterms, onTurn) => openFlux(options, keyterms, onTurn),
});
