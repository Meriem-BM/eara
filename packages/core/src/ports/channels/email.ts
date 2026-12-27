// Emails that Eara sends.

/** An email Eara writes, in reply to a thread when it has one. */
export interface OutgoingEmail {
  /** "Name <address>". */
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  /** The same, designed. Mail clients that can't show it fall back to the text. */
  html?: string;
  /** Where an answer goes, when not to the sender. */
  replyTo?: string;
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
