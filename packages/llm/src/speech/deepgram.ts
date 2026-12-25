/** A Deepgram connection for 16 kHz audio, with the parameters all of them share. */
export function deepgramUrl(path: string, parameters: Record<string, string>): URL {
  const url = new URL(path, 'wss://api.deepgram.com');
  url.search = new URLSearchParams({
    ...parameters,
    encoding: 'linear16',
    sample_rate: '16000',
    // Otherwise Deepgram keeps what is said, to train its models.
    mip_opt_out: 'true',
  }).toString();
  return url;
}

/** The headers that sign a connection in. */
export const deepgramAuth = (apiKey: string) => ({ Authorization: `Token ${apiKey}` });
