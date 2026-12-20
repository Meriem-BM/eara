import { EaraError } from '@eara/core';
import type { HttpOptions } from '../common/types/http.ts';
import { isFinal, request } from '../common/utils/http.ts';

// No error raised about Google carries a URL, a token, a code or a response body.

export const unavailable = () =>
  new EaraError('channel_unavailable', 'Google did not accept the request');

/** No answer, or only rate limits and server errors, however often it was asked. */
const unreachable = () => new EaraError('unavailable', 'Google is unavailable');

/** Google's response: a success, or a refusal the caller reads. */
export async function askGoogle(
  http: HttpOptions,
  url: string,
  init: RequestInit,
): Promise<Response> {
  const response = await request(http, url, init);
  if (!isFinal(response)) throw unreachable();
  return response;
}
