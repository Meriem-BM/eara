import type { Scope } from '@eara/core';
import { mergeInvitation } from '../calendar/merge.ts';
import { occurrencesBetween } from '../calendar/occurrences.ts';
import { organizerOf, readInvitation } from '../calendar/read.ts';
import { privateReply } from './compose.ts';
import type {
  EaraMailboxDeps,
  MailOutcome,
  MailProgress,
  MemberEmail,
  OutsiderEmail,
} from './types.ts';

export const NO_MEETING_LINK =
  "I can only join video meetings (Google Meet, Zoom or Teams), and I couldn't find a link in this invitation.";

/**
 * Saves a member's meeting invitation, every update merged into what was stored for its
 * UID. A new one is answered with when Eara will be there, or that it has no video link.
 * Null when the email carries no invitation it can read: then it's an ordinary email.
 */
export async function saveInvitation(
  deps: EaraMailboxDeps,
  { email, scope, eara }: MemberEmail,
  { joining }: Pick<MailProgress, 'joining'>,
  saveJoining: () => Promise<void>,
): Promise<MailOutcome | null> {
  const invitation = email.calendar === null ? null : readInvitation(email.calendar);
  if (email.calendar === null || invitation === null) return null;
  // An earlier try saved it, then failed to say so.
  if (joining) {
    await confirm(deps, { email, scope, eara }, email.calendar);
    return 'invited';
  }

  const cantJoin = invitation.method === 'REQUEST' && invitation.link === null;
  let refused = false;
  let isNew = false;
  const saved = await update(deps, scope, invitation.uid, email.calendar, (stored) => {
    isNew = stored === null;
    refused = isNew && cantJoin;
    return !refused;
  });
  if (refused) {
    await deps.sender.send({
      ...privateReply(email, eara, NO_MEETING_LINK),
      idempotencyKey: `nolink:${email.messageId}`,
    });
    return 'invite_without_link';
  }
  if (!saved) return 'invite_unchanged';
  if (isNew) {
    await saveJoining();
    await confirm(deps, { email, scope, eara }, email.calendar);
  }
  return 'invited';
}

const YEAR_MS = 365 * 24 * 60 * 60_000;

/** Says when Eara will be there. Nothing for a meeting that is over, or was cancelled. */
async function confirm(
  { meetings, clock, sender }: EaraMailboxDeps,
  { email, scope, eara }: Omit<MemberEmail, 'from'>,
  calendar: string,
): Promise<void> {
  if (meetings === null) return;
  const now = clock.now();
  const inAYear = new Date(now.getTime() + YEAR_MS);
  const [next, ...later] = occurrencesBetween(calendar, now, inAYear);
  if (next === undefined) return;

  const when = whenText(next.start, await meetings.timezone(scope));
  const again = later.length === 0 ? '' : ', and every time after that';
  const text = `I'll be there on ${when}${again}. Please let me in when I ask to join.`;
  await sender.send({
    ...privateReply(email, eara, text),
    idempotencyKey: `joining:${email.messageId}`,
  });
}

/** "Thursday, January 21 at 09:00 (UTC)". */
function whenText(at: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
  return `${day.format(at)} at ${time.format(at)} (${timeZone})`;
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
