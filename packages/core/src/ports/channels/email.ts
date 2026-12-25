// Emails that Eara sends.

/** An email Eara writes: plain text, in reply to a thread when it has one. */
export interface OutgoingEmail {
  /** "Name <address>". */
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  /** Text files, sent with it. */
  attachments?: readonly { filename: string; content: string }[];
  /** The Message-ID it answers, so mail clients thread it. Null for a new thread. */
  inReplyTo: string | null;
  /** The thread's Message-IDs, oldest first. */
  references: string[];
  /** The same key sends the email once, however often it's retried. */
  idempotencyKey: string;
}

export interface EmailSender {
  /** 'already_sent': its idempotency key went out before, so nothing was sent again. */
  send(email: OutgoingEmail): Promise<'sent' | 'already_sent'>;
}
