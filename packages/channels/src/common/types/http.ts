/** How a client reaches its service; tests pass their own fetch, and a sleep that doesn't wait. */
export interface HttpOptions {
  fetch(url: string, init: RequestInit): Promise<Response>;
  timeoutMs?: number;
  /** Waits between tries. */
  sleep?(ms: number): Promise<void>;
}
