import { request } from '@web/lib/request.ts';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

it('gives up on an API that never answers', async () => {
  // Hangs until the caller gives up, as fetch does.
  vi.stubGlobal(
    'fetch',
    (_: URL, { signal }: RequestInit) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason));
      }),
  );
  await expect(request(new URL('http://api.test'), {}, 5)).rejects.toMatchObject({
    name: 'TimeoutError',
  });
});
