import { EaraError, type EmailSender } from '@eara/core';
import { z } from 'zod';

// Resend's REST API: receiving Eara's mail and sending it. The key goes in a header;
// no error raised here carries a URL, a response body or an email's content.

export interface ReceivedEmail {
  /** The message as it arrived (RFC 822), for the email parser. */
  raw: Buffer;
  /** Resend's DMARC verdict: the From domain is the one that sent it. */
  dmarcPass: boolean;
  /**
   * Who it was delivered for, lowercased bare addresses: Received headers' "for"
   * first, then To, CC and Bcc (Resend doesn't say where a Bcc lands).
   */
  recipients: string[];
}

export interface ResendClient extends EmailSender {
  receivedEmail(id: string): Promise<ReceivedEmail>;
}

export interface ResendClientOptions {
  apiKey: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const API = 'https://api.resend.com';
/** Resend refuses requests without one. */
const USER_AGENT = 'eara/1';
const MAX_RETRIES = 2;
const BACKOFF_MS = 500;
/** Worth another try: a moment's rate limit, a server error. A spent quota is not. */
const RETRYABLE = new Set([
  'rate_limit_exceeded',
  'concurrent_idempotent_requests',
  'application_error',
  'service_unavailable',
]);
/** The key went out before with another body: a retry of ours wrote the email again. */
const ALREADY_SENT = 'invalid_idempotent_request';

const Received = z.looseObject({
  raw: z.looseObject({ download_url: z.url() }).nullable(),
  authentication: z.looseObject({ dmarc: z.string() }).nullable(),
  to: z.array(z.string()),
  cc: z.array(z.string()).optional(),
  bcc: z.array(z.string()).optional(),
  received_for: z.array(z.string()).optional(),
});

/** "Nova <eara@fernway.test>" or "eara@fernway.test" → "eara@fernway.test". */
const bareAddress = (address: string) =>
  (address.match(/<([^>]+)>/)?.[1] ?? address).trim().toLowerCase();
const Sent = z.looseObject({ id: z.string().min(1) });
const Refusal = z.looseObject({ name: z.string() });

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createResendClient(options: ResendClientOptions): ResendClient {
  const sleep = options.sleep ?? wait;
  const signal = () => AbortSignal.timeout(options.timeoutMs ?? 15_000);

  /** One API call, retried only when retrying can help. */
  async function call(
    path: string,
    init: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string },
  ): Promise<{ ok: true; body: unknown } | { ok: false; refusal: string }> {
    let refusal = 'no_response';
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      if (attempt > 0) await sleep(BACKOFF_MS * 2 ** (attempt - 1));
      const response = await options
        .fetch(`${API}${path}`, {
          ...init,
          headers: {
            ...init.headers,
            authorization: `Bearer ${options.apiKey}`,
            'user-agent': USER_AGENT,
          },
          signal: signal(),
        })
        // Network or timeout: tried again, then channel_unavailable.
        .catch(() => null);
      if (response === null) continue;
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) return { ok: true, body };
      refusal = Refusal.safeParse(body).data?.name ?? `http_${response.status}`;
      if (!RETRYABLE.has(refusal) && response.status < 500) break;
    }
    return { ok: false, refusal };
  }

  /** The body of a call that must succeed. */
  async function required(path: string, init: Parameters<typeof call>[1]): Promise<unknown> {
    const result = await call(path, init);
    if (!result.ok) throw new EaraError('channel_unavailable', `resend: ${result.refusal}`);
    return result.body;
  }

  return {
    receivedEmail: async (id) => {
      const email = Received.safeParse(
        await required(`/emails/receiving/${encodeURIComponent(id)}`, { method: 'GET' }),
      );
      if (!email.success || email.data.raw === null) {
        throw new EaraError('channel_unavailable', 'resend: no raw message');
      }
      // A signed URL: it needs no key, and must never get ours.
      const raw = await options
        .fetch(email.data.raw.download_url, { method: 'GET', signal: signal() })
        .catch(() => null);
      if (raw === null || !raw.ok)
        throw new EaraError('channel_unavailable', 'resend: raw download');
      return {
        raw: Buffer.from(await raw.arrayBuffer()),
        dmarcPass: email.data.authentication?.dmarc === 'pass',
        recipients: [
          ...new Set(
            [
              ...(email.data.received_for ?? []),
              ...email.data.to,
              ...(email.data.cc ?? []),
              ...(email.data.bcc ?? []),
            ].map(bareAddress),
          ),
        ],
      };
    },
    send: async (email) => {
      const result = await call('/emails', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': email.idempotencyKey },
        body: JSON.stringify({
          from: email.from,
          to: email.to,
          cc: email.cc,
          subject: email.subject,
          text: email.text,
          headers: {
            ...(email.inReplyTo === null ? {} : { 'In-Reply-To': email.inReplyTo }),
            ...(email.references.length === 0 ? {} : { References: email.references.join(' ') }),
          },
        }),
      });
      if (!result.ok && result.refusal === ALREADY_SENT) return 'already_sent';
      if (!result.ok) throw new EaraError('channel_unavailable', `resend: ${result.refusal}`);
      if (!Sent.safeParse(result.body).success) {
        throw new EaraError('channel_unavailable', 'resend: unexpected reply');
      }
      return 'sent';
    },
  };
}
