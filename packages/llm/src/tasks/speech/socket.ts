import WebSocket from 'ws';

export interface SocketHandlers {
  onOpen(): void;
  /** Binary frames arrive as bytes, text frames as a string. */
  onMessage(data: Uint8Array | string): void;
  onClose(): void;
}

export interface Socket {
  send(data: string | Uint8Array): void;
  close(): void;
}

/** Opens a socket; adapters take it as a parameter so tests can hand in a fake one. */
export type Connect = (
  url: string,
  headers: Record<string, string>,
  handlers: SocketHandlers,
) => Socket;

export const connectWebSocket: Connect = (url, headers, handlers) => {
  const socket = new WebSocket(url, { headers });
  socket.on('open', () => handlers.onOpen());
  socket.on('message', (data, isBinary) => {
    const bytes = Buffer.isBuffer(data)
      ? data
      : Buffer.concat(Array.isArray(data) ? data : [Buffer.from(data)]);
    handlers.onMessage(isBinary ? new Uint8Array(bytes) : bytes.toString('utf8'));
  });
  // 'close' always follows 'error'; reconnecting is decided there.
  socket.on('error', () => {});
  socket.on('close', () => handlers.onClose());
  return {
    send: (data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    close: () => socket.close(),
  };
};
