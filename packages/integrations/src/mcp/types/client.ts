export interface McpServer {
  url: string;
  headers: Record<string, string>;
  /** Tests pass their own. */
  fetch: typeof fetch;
}
