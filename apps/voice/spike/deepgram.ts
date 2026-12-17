import WebSocket from 'ws';

const key = () => {
  const value = process.env.DEEPGRAM_API_KEY;
  if (!value) throw new Error('DEEPGRAM_API_KEY missing');
  return value;
};

export interface FluxTurn {
  event: 'StartOfTurn' | 'Update' | 'EagerEndOfTurn' | 'TurnResumed' | 'EndOfTurn';
  turnIndex: number;
  transcript: string;
}

/**
 * Flux on 16 kHz mono PCM. Connects on the first audio (Flux closes a socket that
 * gets none) and reconnects whenever it drops; turn events come back as they happen.
 */
export function openFlux(
  onTurn: (turn: FluxTurn) => void,
  onState: (state: string) => void = () => {},
  initialKeyterms: readonly string[] = ['Eara'],
) {
  let keyterms = [...initialKeyterms];
  const params = new URLSearchParams({
    model: 'flux-general-en',
    encoding: 'linear16',
    sample_rate: '16000',
    eager_eot_threshold: '0.4',
    eot_threshold: '0.7',
  });
  let socket: WebSocket | null = null;
  let closed = false;
  const connect = () => {
    const query = new URLSearchParams(params);
    for (const term of keyterms) query.append('keyterm', term);
    const next = new WebSocket(`wss://api.deepgram.com/v2/listen?${query}`, {
      headers: { Authorization: `Token ${key()}` },
    });
    next.on('message', (data, isBinary) => {
      if (isBinary) return;
      const message = JSON.parse(String(data));
      if (message.type === 'TurnInfo') {
        onTurn({
          event: message.event,
          turnIndex: message.turn_index,
          transcript: message.transcript,
        });
      } else if (message.type === 'Error' || message.type === 'FatalError') {
        onState(`error:${message.code ?? message.type}`);
      }
    });
    next.on('error', (error) => onState(`socket-error:${error.message}`));
    next.on('close', () => {
      if (socket === next) socket = null;
      if (!closed) onState('closed');
    });
    onState('connecting');
    return next;
  };
  return {
    send: (pcm: Buffer) => {
      if (closed) return;
      socket ??= connect();
      if (socket.readyState === WebSocket.OPEN) socket.send(pcm);
    },
    /** The names the transcriber should expect; takes effect mid-stream. */
    setKeyterms: (terms: readonly string[]) => {
      keyterms = [...new Set(terms)];
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'Configure', keyterms }));
      }
    },
    close: () => {
      closed = true;
      socket?.close();
    },
  };
}

/**
 * Aura-2 over a websocket kept open for the meeting, so the first word isn't a connect.
 * If Deepgram closes it, it reopens at once; anything sent meanwhile waits and goes out
 * when it is open again, so no words are lost.
 */
export function openSpeech(
  voice: string,
  onAudio: (pcm: Buffer) => void,
  onControl: (type: string) => void,
) {
  const params = new URLSearchParams({ model: voice, encoding: 'linear16', sample_rate: '16000' });
  let socket: WebSocket;
  let closed = false;
  let waiting: string[] = [];
  const connect = () => {
    const next = new WebSocket(`wss://api.deepgram.com/v1/speak?${params}`, {
      headers: { Authorization: `Token ${key()}` },
    });
    socket = next;
    next.on('message', (data, isBinary) => {
      if (isBinary) onAudio(Buffer.from(data as Buffer));
      else onControl(String(JSON.parse(String(data)).type));
    });
    next.on('error', (error) => onControl(`error:${error.message}`));
    next.on('open', () => {
      for (const message of waiting) next.send(message);
      waiting = [];
    });
    next.on('close', (code, reason) => {
      if (closed) return;
      onControl(`closed:${code}:${String(reason).slice(0, 80)}`);
      setTimeout(connect, 50);
    });
  };
  connect();
  const send = (message: object) => {
    const text = JSON.stringify(message);
    if (socket.readyState === WebSocket.OPEN) socket.send(text);
    else waiting.push(text);
  };
  return {
    say: (text: string) => send({ type: 'Speak', text }),
    flush: () => send({ type: 'Flush' }),
    clear: () => {
      // Nothing queued should be spoken after a stop.
      waiting = [];
      send({ type: 'Clear' });
    },
    close: () => {
      closed = true;
      socket.close();
    },
  };
}

/** A whole clip as mp3, for the fake participants' lines. */
export async function speakMp3(text: string, voice: string): Promise<Buffer> {
  const response = await fetch(`https://api.deepgram.com/v1/speak?model=${voice}&encoding=mp3`, {
    method: 'POST',
    headers: { Authorization: `Token ${key()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) throw new Error(`deepgram speak ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
