/** The little of a WebSocket the Gateway uses. Node's own WebSocket fits. */
export interface GatewaySocket {
  send(data: string): void;
  close(code?: number): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
}

export interface DiscordGatewayOptions {
  token: string;
  connect(url: string): GatewaySocket;
  /** A message was written where the bot can read it. `botUserId` is the bot's own. */
  onMessage(data: unknown, botUserId: string): Promise<void> | void;
  /** Someone reacted to a message the bot can read. */
  onReaction(data: unknown, botUserId: string): Promise<void> | void;
  log(message: string, fields: Record<string, string | number>): void;
  /** What someone has to look at: Eara no longer hears Discord, or missed something. */
  logError(message: string, fields: Record<string, string | number>): void;
}

/** One connection to Discord, from opening it to its end. */
export interface Session {
  /** The close code, once it's over. */
  ended: Promise<number>;
  end(code: number): void;
}
