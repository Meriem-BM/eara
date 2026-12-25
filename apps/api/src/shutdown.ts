import type { ServerType } from '@hono/node-server';

const IDLE_CHECK_MS = 100;

/**
 * Takes no new requests and waits for those in progress, but no longer than `maxMs`:
 * what is left then is cut off. True when every request got its answer.
 */
export async function finishRequests(server: ServerType, maxMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const closed = new Promise<true>((resolve) => {
    server.close(() => resolve(true));
  });
  const tooLong = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), maxMs);
  });
  // Browsers and proxies keep a connection open after their answer, for the next request.
  const idle = setInterval(() => {
    if ('closeIdleConnections' in server) server.closeIdleConnections();
  }, IDLE_CHECK_MS);
  const finished = await Promise.race([closed, tooLong]);
  clearInterval(idle);
  clearTimeout(timer);
  if (!finished && 'closeAllConnections' in server) server.closeAllConnections();
  return finished;
}
