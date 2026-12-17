import type {
  Answer,
  AssistantDirectory,
  Connection,
  ConnectionDirectory,
  EmailAskChecker,
  EmailSender,
  InboundMessage,
  MeetingInviteDirectory,
  MeetingInviteStore,
  MeetingParticipant,
  MemberDirectory,
  ReadyThread,
  Scope,
} from '@eara/core';
import { mergeInvitation, organizerOf, readInvitation } from '../../calendar/invitation.ts';
import { formatAnswer } from '../../common/format-answer.ts';
import type { ReceivedEmail } from '../../resend/client.ts';
import { type ParsedEmail, parseInboundEmail } from '../parse.ts';
import { emailToInbound } from '../to-inbound.ts';
import { privateReply, replyAll, type Sender } from './replies.ts';

// The assistant's own mailbox. A member's email to it (To, CC or Bcc) is remembered
// first; then, if its new text asks the assistant something, it answers. On the
// thread it uses only what everyone on it may see; whatever only the asker may see
// goes to the asker alone. Mail from anyone else is neither stored nor answered, so
// nobody can fill a workspace's memory by writing to its assistant.

export const CANT_SHARE_HERE = "I can't share that here; I've sent you what I know.";
export const COULD_NOT_ANSWER = "I couldn't answer this just now. Please ask me again.";
export const NO_MEETING_LINK =
  "I can only join video meetings (Google Meet, Zoom or Teams), and I couldn't find a link in this invitation.";

/** What became of one email; logged as is (no content). */
export type MailOutcome =
  | 'unknown_address'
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
}
export const NOT_STARTED: MailProgress = { remembered: false, asked: false };

export interface EaraMailboxDeps {
  resend: { receivedEmail(id: string): Promise<ReceivedEmail> };
  sender: EmailSender;
  assistants: AssistantDirectory;
  members: MemberDirectory;
  connections: ConnectionDirectory;
  /** Links the member's own connection to the assistant's address, the first time. */
  link(
    scope: Scope,
    request: { channel: 'email'; externalRef: string },
  ): Promise<{
    connectionId: string;
  }>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** Turns the buffered thread into memory now, before any reply. */
  drain(target: ReadyThread): Promise<unknown>;
  /** Who each person on the email is in the workspace (null when unknown). */
  people(scope: Scope, participants: readonly MeetingParticipant[]): Promise<(string | null)[]>;
  /** The assistant's name and company, in the asker's scope. */
  identity(scope: Scope): Promise<{ name: string; company: string }>;
  asks: EmailAskChecker;
  /** Meeting invitations to the assistant: it joins the meetings they describe. */
  invites: MeetingInviteStore;
  /** Who invited the assistant to a meeting: an outside organizer's changes go in their name. */
  inviters: MeetingInviteDirectory;
  /** The answer in that scope (a room scope for the thread); threadRef ties follow-ups. */
  answer(scope: Scope, input: { question: string; threadRef: string }): Promise<Answer>;
}

export function createEaraMailbox(deps: EaraMailboxDeps) {
  /** The email, which assistant it reached, and the member who sent it; else why not. */
  async function open(emailId: string) {
    const received = await deps.resend.receivedEmail(emailId);
    const reached = await assistantReached(deps, received.recipients);
    if (reached === null) return 'unknown_address' as const;
    const email = await parseInboundEmail(received.raw, {
      isOurs: (address) => address === reached.address,
      senderVerified: () => received.dmarcPass,
    });
    const sender = email.from.person.email;
    if (!email.from.verified || sender === reached.address) return 'unverified' as const;
    const personId = await deps.members.findMember(reached.workspaceId, sender);
    if (personId === null) {
      // Someone outside the company may still move or cancel a meeting they organize.
      return email.calendar === null
        ? ('not_member' as const)
        : {
            outsider: true as const,
            email,
            calendar: email.calendar,
            workspaceId: reached.workspaceId,
          };
    }
    const scope = { workspaceId: reached.workspaceId, personId };
    const identity = await deps.identity(scope);
    return { email, scope, eara: { ...identity, address: reached.address } };
  }

  return {
    /**
     * Remembers the email, then answers it if it asks something. Each step done is
     * saved through `save`, so a retry after a failure starts at the next one; sends
     * carry idempotency keys, so a retry never mails anyone twice.
     */
    receive: async (
      emailId: string,
      progress: MailProgress,
      save: (progress: MailProgress, workspaceId: string) => Promise<void>,
    ): Promise<MailOutcome> => {
      const opened = await open(emailId);
      if (typeof opened === 'string') return opened;
      if (opened.outsider === true) return organizerUpdate(deps, opened);
      const { email, scope, eara } = opened;
      // An invitation asks the assistant to a meeting: it isn't remembered or answered.
      const invited =
        email.calendar === null ? null : await invite(deps, scope, email, email.calendar, eara);
      if (invited !== null) return invited;
      if (!progress.remembered) {
        await remember(deps, scope, email);
        await save({ remembered: true, asked: false }, scope.workspaceId);
      }
      if (email.automated || email.note === '') return 'remembered';
      if (!progress.asked) {
        const asked = await deps.asks.asks({
          assistantName: eara.name,
          subject: email.subject,
          text: email.note,
        });
        if (!asked) return 'remembered';
        await save({ remembered: true, asked: true }, scope.workspaceId);
      }
      await reply(deps, scope, email, eara, email.oursOnThread.includes(eara.address));
      return 'answered';
    },
    /** When answering failed for good: the asker hears so, rather than nothing. */
    apologize: async (emailId: string): Promise<void> => {
      const opened = await open(emailId);
      if (typeof opened === 'string' || opened.outsider === true) return;
      await deps.sender.send({
        ...privateReply(opened.email, opened.eara, COULD_NOT_ANSWER),
        idempotencyKey: `sorry:${opened.email.messageId}`,
      });
    },
  };
}

/**
 * Saves a meeting invitation, every update merged into what was stored for its UID.
 * One that is new and has no video link gets one reply instead. Null when the calendar
 * part isn't an invitation it can read: then it's an ordinary email.
 */
async function invite(
  deps: EaraMailboxDeps,
  scope: Scope,
  email: ParsedEmail,
  calendar: string,
  eara: Sender,
): Promise<MailOutcome | null> {
  const invitation = readInvitation(calendar);
  if (invitation === null) return null;
  let withoutLink = false;
  const saved = await deps.invites.update(scope, invitation.uid, async (stored) => {
    if (stored === null && invitation.method === 'REQUEST' && invitation.link === null) {
      withoutLink = true;
      return null;
    }
    const merged = mergeInvitation(stored, calendar);
    return merged.changed ? { uid: invitation.uid, ics: merged.ics, active: merged.active } : null;
  });
  if (withoutLink) {
    await deps.sender.send({
      ...privateReply(email, eara, NO_MEETING_LINK),
      idempotencyKey: `nolink:${email.messageId}`,
    });
    return 'invite_without_link';
  }
  return saved === 'saved' ? 'invited' : 'invite_unchanged';
}

/**
 * A verified sender outside the company, about a meeting a member already invited the
 * assistant to: applied (in the inviter's name) only if they organize it. They can't
 * add a meeting, and get no reply either way.
 */
async function organizerUpdate(
  deps: EaraMailboxDeps,
  outsider: { email: ParsedEmail; calendar: string; workspaceId: string },
): Promise<MailOutcome> {
  const invitation = readInvitation(outsider.calendar);
  if (invitation === null) return 'not_member';
  const inviterId = await deps.inviters.inviterOf(outsider.workspaceId, invitation.uid);
  if (inviterId === null) return 'not_member';
  const sender = outsider.email.from.person.email;
  const saved = await deps.invites.update(
    { workspaceId: outsider.workspaceId, personId: inviterId },
    invitation.uid,
    async (stored) => {
      if (stored === null || organizerOf(stored) !== sender) return null;
      const merged = mergeInvitation(stored, outsider.calendar);
      return merged.changed
        ? { uid: invitation.uid, ics: merged.ics, active: merged.active }
        : null;
    },
  );
  return saved === 'saved' ? 'invited' : 'not_member';
}

/** The first delivery address that belongs to an assistant, and its workspace. */
async function assistantReached(
  deps: EaraMailboxDeps,
  recipients: readonly string[],
): Promise<{ address: string; workspaceId: string } | null> {
  for (const address of recipients) {
    const workspaceId = await deps.assistants.workspaceForAddress(address);
    if (workspaceId !== null) return { address, workspaceId };
  }
  return null;
}

/**
 * Buffers the email in the member's name and drains its thread now, so the answer can
 * use it. A message buffered before (a retry, or the same email reaching us twice) is
 * kept once; the drain then has nothing new.
 */
async function remember(deps: EaraMailboxDeps, scope: Scope, email: ParsedEmail): Promise<void> {
  // One connection per member to the assistant's address: buffered mail is drained in its owner's name.
  const externalRef = `assistant:${scope.personId}`;
  const connectionId =
    (await deps.connections.findConnection('email', externalRef))?.connectionId ??
    (await deps.link(scope, { channel: 'email', externalRef })).connectionId;
  const connection = { connectionId, workspaceId: scope.workspaceId, ownerId: scope.personId };
  for (const message of emailToInbound(email)) {
    await deps.buffer(connection, message);
  }
  await deps.drain({ ...connection, threadExternalId: email.threadId });
}

/**
 * On the thread, the answer may use only what everyone on it may see (a room scope).
 * When that leaves nothing but the asker alone knows something, the thread hears
 * that, and the asker gets it privately. Bcc'd mail, and a thread with someone memory
 * can't place, are answered to the asker alone.
 */
async function reply(
  deps: EaraMailboxDeps,
  scope: Scope,
  email: ParsedEmail,
  eara: Sender,
  onThread: boolean,
): Promise<void> {
  const question = { question: email.note, threadRef: email.threadId };
  const others = [...email.to, ...email.cc].filter(
    (person) => person.email !== email.from.person.email,
  );
  const ids = onThread ? await deps.people(scope, others) : [];
  const listeners = [...new Set([scope.personId, ...ids.filter((id) => id !== null)])].toSorted();
  const placed = ids.every((id) => id !== null);

  if (!onThread || !placed) {
    const answer = await deps.answer(scope, question);
    await deps.sender.send(privateReply(email, eara, formatAnswer(answer)));
    return;
  }
  if (listeners.length === 1) {
    await deps.sender.send(replyAll(email, eara, formatAnswer(await deps.answer(scope, question))));
    return;
  }
  const room = await deps.answer({ ...scope, listenerIds: listeners }, question);
  if (!room.abstained) {
    await deps.sender.send(replyAll(email, eara, formatAnswer(room)));
    return;
  }
  const mine = await deps.answer(scope, question);
  if (mine.abstained) {
    await deps.sender.send(replyAll(email, eara, formatAnswer(room)));
    return;
  }
  await deps.sender.send(replyAll(email, eara, CANT_SHARE_HERE));
  await deps.sender.send(privateReply(email, eara, formatAnswer(mine)));
}
