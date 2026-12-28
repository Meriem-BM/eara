import type {
  Answer,
  AssistantDirectory,
  Clock,
  Connection,
  ConnectionDirectory,
  EmailReplyChecker,
  EmailSender,
  InboundMessage,
  MeetingInviteDirectory,
  MeetingInviteStore,
  MemberDirectory,
  ReadyThread,
  Scope,
} from '@eara/core';
import type { ParsedEmail } from './parse/types.ts';
import type { ReceivedEmail } from './resend.ts';

/** What became of one email, logged as is (no content). */
export type MailOutcome =
  | 'unknown_address'
  | 'passed_on'
  | 'which_company'
  | 'automated'
  | 'unverified'
  | 'not_member'
  | 'remembered'
  | 'answered'
  | 'invited'
  | 'invite_unchanged'
  | 'invite_without_link';

/** How far handling an email got, so a retry picks up there: kept by the caller. */
export interface MailProgress {
  remembered: boolean;
  /** The ask check said yes: only the answer is left. */
  asked: boolean;
  /** The invitation is saved: only saying when Eara will be there is left. */
  joining: boolean;
}

/** The assistant, as its emails are signed. */
export interface Sender {
  name: string;
  address: string;
  company: string;
}

/** A member's email to their assistant. */
export interface MemberEmail {
  from: 'member';
  email: ParsedEmail;
  scope: Scope;
  eara: Sender;
}

/** A calendar update from someone in no company: maybe the organizer of a meeting. */
export interface OutsiderEmail {
  from: 'outsider';
  email: ParsedEmail;
  calendar: string;
}

/** A member of several companies, and nothing says which this email is for. */
export interface UnsureEmail {
  from: 'unsure';
  email: ParsedEmail;
  /** The names of their companies. */
  companies: string[];
}

/** An email to the contact address, for whoever runs Eara. */
export interface ContactEmail {
  from: 'contact';
  email: ParsedEmail;
  contact: ContactInbox;
}

/** The address people write to with questions about Eara, and where those emails go. */
export interface ContactInbox {
  address: string;
  forwardTo: string;
}

/** Mail that is neither stored nor answered, and why. */
export interface RefusedEmail {
  from: 'refused';
  outcome: MailOutcome;
}

export interface EaraMailboxDeps {
  /** Eara's one address, which every company writes to. */
  address: string;
  /** Null when there is no contact address. */
  contact: ContactInbox | null;
  resend: { receivedEmail(id: string): Promise<ReceivedEmail> };
  sender: EmailSender;
  assistants: AssistantDirectory;
  members: MemberDirectory;
  connections: ConnectionDirectory;
  /** Links the member's own connection to the assistant's address, the first time. */
  link(
    scope: Scope,
    request: { channel: 'email'; externalRef: string },
  ): Promise<{ connectionId: string }>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** Turns the buffered thread into memory now, before any reply. */
  drain(target: ReadyThread): Promise<unknown>;
  /** Who each address belongs to in the workspace, or null. Anyone can type any name. */
  people(scope: Scope, emails: readonly string[]): Promise<(string | null)[]>;
  /** The assistant's name and company, in the asker's scope. */
  identity(scope: Scope): Promise<{ name: string; company: string }>;
  /** Does the newest text ask the assistant something? */
  emailCheck: EmailReplyChecker;
  /** Meeting invitations to the assistant: it joins the meetings they describe. */
  invites: MeetingInviteStore;
  /** Whether Eara can join meetings here, and the time zone it says their time in. */
  meetings: { timezone(scope: Scope): Promise<string> } | null;
  clock: Clock;
  /** Who invited the assistant to a meeting: an outside organizer's changes go in their name. */
  inviters: MeetingInviteDirectory;
  /**
   * The answer in that scope (a room scope for the thread). `threadRef` ties follow-ups.
   * `key` is the same each time this email is answered for the same readers, so a
   * retried job carries on with the run it started.
   */
  answer(
    scope: Scope,
    input: { question: string; threadRef: string; subject: string | null; key: string },
  ): Promise<Answer>;
}
