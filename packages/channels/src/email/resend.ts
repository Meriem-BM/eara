import { type HttpOptions, jsonOf, retry, send } from '@eara/connect';
import { EaraError, type EmailSender, type OutgoingEmail } from '@eara/core';
import { z } from 'zod';

// Resend's REST API: receiving Eara's mail and sending it. The key goes in a header,
// and no error raised here carries a URL, a response body or an email's content.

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

export interface ResendClientOptions extends HttpOptions {
  apiKey: string;
}

const API = 'https://api.resend.com';
/** Resend refuses requests without one. */
const USER_AGENT = 'eara/1';
/** Worth another try: a moment's rate limit, a server error. A spent quota is not. */
const RETRYABLE = new Set([
  'no_response',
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
const Sent = z.looseObject({ id: z.string().min(1) });
const Refusal = z.looseObject({ name: z.string() });

type Reply = { ok: true; body: unknown } | { ok: false; refusal: string; final: boolean };

export function createResendClient(options: ResendClientOptions): ResendClient {
  async function callOnce(path: string, init: RequestInit): Promise<Reply> {
    const response = await send(options, `${API}${path}`, {
      ...init,
      headers: {
        ...init.headers,
        authorization: `Bearer ${options.apiKey}`,
        'user-agent': USER_AGENT,
      },
    });
    if (response === null) return { ok: false, refusal: 'no_response', final: false };
    const body = await jsonOf(response);
    if (response.ok) return { ok: true, body };
    const refusal = Refusal.safeParse(body).data?.name ?? `http_${response.status}`;
    return { ok: false, refusal, final: !RETRYABLE.has(refusal) && response.status < 500 };
  }

  const call = (path: string, init: RequestInit) =>
    retry(
      () => callOnce(path, init),
      (reply) => !reply.ok && !reply.final,
      options.sleep,
    );

  return {
    receivedEmail: async (id) => {
      const reply = await call(`/emails/receiving/${encodeURIComponent(id)}`, { method: 'GET' });
      if (!reply.ok) throw unavailable(reply.refusal);
      const email = Received.safeParse(reply.body);
      if (!email.success || email.data.raw === null) throw unavailable('no raw message');
      // A signed URL: it needs no key, and must never get ours.
      const raw = await send(options, email.data.raw.download_url, { method: 'GET' });
      if (!raw?.ok) throw unavailable('raw download');
      return {
        raw: Buffer.from(await raw.arrayBuffer()),
        dmarcPass: email.data.authentication?.dmarc === 'pass',
        recipients: recipientsOf(email.data),
      };
    },
    send: async (email) => {
      const reply = await call('/emails', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': email.idempotencyKey },
        body: JSON.stringify(emailRequest(email)),
      });
      if (!reply.ok && reply.refusal === ALREADY_SENT) return 'already_sent';
      if (!reply.ok) throw unavailable(reply.refusal);
      if (!Sent.safeParse(reply.body).success) throw unavailable('unexpected reply');
      return 'sent';
    },
  };
}

const unavailable = (reason: string) => new EaraError('channel_unavailable', `resend: ${reason}`);

function recipientsOf(email: z.infer<typeof Received>): ReceivedEmail['recipients'] {
  const { received_for = [], to, cc = [], bcc = [] } = email;
  return [...new Set([...received_for, ...to, ...cc, ...bcc].map(bareAddress))];
}

/** "Nova <eara@fernway.test>" or "eara@fernway.test" → "eara@fernway.test". */
const bareAddress = (address: string) =>
  (address.match(/<([^>]+)>/)?.[1] ?? address).trim().toLowerCase();

/** The email as Resend's API asks for it. */
const emailRequest = (email: OutgoingEmail) => ({
  from: email.from,
  to: email.to,
  cc: email.cc,
  subject: email.subject,
  text: email.text,
  ...(email.html === undefined ? {} : { html: email.html }),
  ...(email.replyTo === undefined ? {} : { reply_to: email.replyTo }),
  ...(email.attachments === undefined
    ? {}
    : {
        attachments: email.attachments.map(({ filename, content }) => ({
          filename,
          content: Buffer.from(content, 'utf8').toString('base64'),
        })),
      }),
  headers: {
    ...(email.inReplyTo === null ? {} : { 'In-Reply-To': email.inReplyTo }),
    ...(email.references.length === 0 ? {} : { References: email.references.join(' ') }),
  },
});

// Resend's webhooks carry metadata only: for a received email, its id. The message
// itself is fetched with that id (client.ts).

const EmailReceived = z.looseObject({
  type: z.literal('email.received'),
  data: z.looseObject({ email_id: z.string().min(1) }),
});

/** The id of the email an email.received event announces, or null for any other event. */
export function receivedEmailId(json: unknown): string | null {
  const event = EmailReceived.safeParse(json);
  return event.success ? event.data.data.email_id : null;
}
