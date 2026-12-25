import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { finishRequests } from '@api/shutdown.ts';
import { expect, it } from 'vitest';

// Stopping the API while someone waits for an answer, over a real HTTP server.

/** A server with one request in progress, answered when the test says so. */
async function busyServer() {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  let arrived = () => {};
  const inProgress = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  const server = createServer(async (_, response) => {
    arrived();
    await answered;
    response.end('the answer');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const response = fetch(url).then(
    (res) => res.text(),
    () => 'cut off',
  );
  await inProgress;
  return { server, url, answer, response };
}

it('answers a request in progress before it ends, and takes no new ones', async () => {
  const { server, url, answer, response } = await busyServer();
  let ended = false;
  const finished = finishRequests(server, 10_000).then((all) => {
    ended = true;
    return all;
  });

  await expect(fetch(url)).rejects.toThrow();
  expect(ended).toBe(false);
  answer();
  expect(await response).toBe('the answer');
  // Soon after: the caller's connection, kept open for more requests, isn't waited for.
  const started = Date.now();
  expect(await finished).toBe(true);
  expect(Date.now() - started).toBeLessThan(1_000);
});

it('cuts off a request that takes too long, and says so', async () => {
  const { server, response } = await busyServer();
  expect(await finishRequests(server, 50)).toBe(false);
  expect(await response).toBe('cut off');
});
