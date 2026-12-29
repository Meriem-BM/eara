import WebSocket from 'ws';
import type { Connect } from './types/socket.ts';

const FIRST_WAIT_MS = 50;
const LONGEST_WAIT_MS = 5_000;

export const connectWebSocket: Connect = (url, headers, handlers) => {
  const socket = new WebSocket(url, { headers });
  socket.on('open', () => handlers.onOpen());
  socket.on('message', (data, isBinary) => {
    const bytes = Buffer.isBuffer(data)
      ? data
      : Buffer.concat(Array.isArray(data) ? data : [Buffer.from(data)]);
    handlers.onMessage(isBinary ? new Uint8Array(bytes) : bytes.toString('utf8'));
  });
  // A 'close' always follows an 'error', and that is where we connect again.
  socket.on('error', () => {});
  socket.on('close', () => handlers.onClose());

  return {
    send: (data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    close: () => socket.close(),
  };
};

/** How long to wait before connecting again: twice as long each time, until it works. */
export function createReconnectWait() {
  let waitMs = FIRST_WAIT_MS;

  return {
    next: () => {
      const current = waitMs;
      waitMs = Math.min(waitMs * 2, LONGEST_WAIT_MS);
      return current;
    },
    reset: () => {
      waitMs = FIRST_WAIT_MS;
    },
  };
}
