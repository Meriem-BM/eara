import type { HttpOptions } from '@eara/connect';
import type { EmailSender } from '@eara/core';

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

export type Reply = { ok: true; body: unknown } | { ok: false; refusal: string; final: boolean };
