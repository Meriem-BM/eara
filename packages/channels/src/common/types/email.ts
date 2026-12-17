import type { Connection, ConnectionDirectory, InboundMessage } from '@eara/core';

export interface EmailPerson {
  name: string;
  /** Lowercased. */
  email: string;
}

export interface EmailMessage {
  sender: EmailPerson;
  /** True only when our mail server confirmed the sender's domain. */
  verified: boolean;
  at: Date;
  text: string;
}

/** The original inside a forwarded email. */
export interface ForwardedPart {
  sender: EmailPerson;
  /** null when the block's date can't be read. */
  at: Date | null;
  text: string;
}

export interface ParsedEmail {
  messageId: string;
  /** The first message the thread refers to, or this one. */
  threadId: string;
  /** The thread's Message-IDs (References), oldest first. */
  references: string[];
  /** An auto-reply or bulk mail (Auto-Submitted, Precedence): never answered. */
  automated: boolean;
  /** Our own addresses found on To or CC (lowercased); they are not people. */
  oursOnThread: string[];
  /** Who sent this email (the forwarder, for a forward), and whether that checked out. */
  from: { person: EmailPerson; verified: boolean };
  /** What the sender wrote themselves: empty for a bare forward. */
  note: string;
  subject: string | null;
  to: EmailPerson[];
  cc: EmailPerson[];
  /** The email itself, then the message it forwards, if any. Never empty. */
  messages: EmailMessage[];
  /** A meeting invitation it carries (iCalendar text), else null. */
  calendar: string | null;
}

export interface EmailOptions {
  /** Whether a (lowercased) address is ours, not a person's: kept off To and CC. */
  isOurs(address: string): boolean;
  /**
   * Whether the From domain really sent it, given the Authentication-Results values
   * (top first) and that domain.
   */
  senderVerified(authResults: readonly string[], domain: string): boolean;
}

export interface ForwardingSettings {
  /** Our inbound domain: addresses on it are ours, not people. */
  ourDomain: string;
  /** The name our mail server writes in Authentication-Results. */
  authservId: string;
}

export interface EmailInboxDeps extends ForwardingSettings {
  connections: ConnectionDirectory;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
}
