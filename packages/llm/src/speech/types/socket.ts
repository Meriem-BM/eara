export interface SocketHandlers {
  onOpen(): void;
  /** Audio comes as bytes, everything else as text. */
  onMessage(data: Uint8Array | string): void;
  onClose(): void;
}

export interface Socket {
  send(data: string | Uint8Array): void;
  close(): void;
}

/** Tests pass their own, with no network. */
export type Connect = (
  url: string,
  headers: Record<string, string>,
  handlers: SocketHandlers,
) => Socket;
