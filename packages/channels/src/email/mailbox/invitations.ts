import type { Scope } from '@eara/core';
import { mergeInvitation } from '../../calendar/merge.ts';
import { organizerOf, readInvitation } from '../../calendar/read.ts';
import type {
  EaraMailboxDeps,
  MailOutcome,
  MemberEmail,
  OutsiderEmail,
} from '../../common/types/mailbox.ts';
import { privateReply } from './compose.ts';

export const NO_MEETING_LINK =
  "I can only join video meetings (Google Meet, Zoom or Teams), and I couldn't find a link in this invitation.";

/**
 * Saves a member's meeting invitation, every update merged into what was stored for its
 * UID. One that is new and has no video link gets a reply instead. Null when the email
 * carries no invitation it can read: then it's an ordinary email.
 */
export async function saveInvitation(
  deps: EaraMailboxDeps,
  { email, scope, eara }: MemberEmail,
): Promise<MailOutcome | null> {
  const invitation = email.calendar === null ? null : readInvitation(email.calendar);
  if (email.calendar === null || invitation === null) return null;

  const cantJoin = invitation.method === 'REQUEST' && invitation.link === null;
  let refused = false;
  const saved = await update(deps, scope, invitation.uid, email.calendar, (stored) => {
    refused = stored === null && cantJoin;
    return !refused;
  });
  if (refused) {
    await deps.sender.send({
      ...privateReply(email, eara, NO_MEETING_LINK),
      idempotencyKey: `nolink:${email.messageId}`,
    });
    return 'invite_without_link';
  }
  return saved ? 'invited' : 'invite_unchanged';
}

/**
 * A verified sender in no company, about a meeting members already invited the
 * assistant to: applied (in each inviter's name, in each company that has it) only if
 * they organize it. They can't add a meeting, and get no reply either way.
 */
export async function applyOutsiderUpdate(
  deps: EaraMailboxDeps,
  { email, calendar }: OutsiderEmail,
): Promise<MailOutcome> {
  const invitation = readInvitation(calendar);
  if (invitation === null) return 'not_member';
  const sender = email.from.person.email;
  let saved = false;
  for (const inviter of await deps.inviters.invitersOf(invitation.uid)) {
    const changed = await update(
      deps,
      inviter,
      invitation.uid,
      calendar,
      (stored) => stored !== null && organizerOf(stored) === sender,
    );
    saved ||= changed;
  }
  return saved ? 'invited' : 'not_member';
}

/** Merges the calendar into what is stored, if that may be changed. True when something changed. */
async function update(
  { invites }: EaraMailboxDeps,
  scope: Scope,
  uid: string,
  calendar: string,
  allowed: (stored: string | null) => boolean,
): Promise<boolean> {
  const result = await invites.update(scope, uid, async (stored) => {
    if (!allowed(stored)) return null;
    const { ics, changed, active } = mergeInvitation(stored, calendar);
    return changed ? { uid, ics, active } : null;
  });
  return result === 'saved';
}
