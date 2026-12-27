import type { SenderCompany } from '@eara/core';
import { readInvitation } from '../calendar/read.ts';
import { parseInboundEmail } from './parse/parse.ts';
import type {
  ContactEmail,
  EaraMailboxDeps,
  MailOutcome,
  MemberEmail,
  OutsiderEmail,
  RefusedEmail,
  UnsureEmail,
} from './types.ts';

/** The email, and the member and company it's from, or why not. */
export async function openEmail(
  deps: EaraMailboxDeps,
  emailId: string,
): Promise<MemberEmail | OutsiderEmail | UnsureEmail | ContactEmail | RefusedEmail> {
  const { address, contact } = deps;
  const received = await deps.resend.receivedEmail(emailId);
  const sentTo = (ours: string) =>
    received.recipients.some((recipient) => recipient.toLowerCase() === ours);
  const forContact = contact !== null && sentTo(contact.address);
  if (!forContact && !sentTo(address)) return refused('unknown_address');

  const email = await parseInboundEmail(received.raw, {
    isOurs: (candidate) => candidate === address,
    senderVerified: received.dmarcPass,
  });
  const sender = email.from.person.email;
  if (forContact) {
    // An email of ours coming back would go round forever.
    return sender === address ? refused('automated') : { from: 'contact', email, contact };
  }
  if (!email.from.verified || sender === address) return refused('unverified');

  const { calendar } = email;
  const uid = calendar === null ? null : (readInvitation(calendar)?.uid ?? null);
  const companies = await deps.assistants.senderCompanies(sender, {
    threadId: email.threadId,
    uid,
  });
  // Someone in no company may still move or cancel a meeting they organize.
  if (companies.length === 0) {
    return calendar === null ? refused('not_member') : { from: 'outsider', email, calendar };
  }
  const workspaceId = chooseCompany(companies, email.subject);
  if (workspaceId === null) {
    return { from: 'unsure', email, companies: companies.map((company) => company.name) };
  }

  const personId = await deps.members.findMember(workspaceId, sender);
  if (personId === null) return refused('not_member');
  const scope = { workspaceId, personId };
  return { from: 'member', email, scope, eara: { ...(await deps.identity(scope)), address } };
}

const refused = (outcome: MailOutcome): RefusedEmail => ({ from: 'refused', outcome });

// Everyone writes to one address, so an email's company is found from its sender:
// their only company, or the one that already has the thread (a reply, or an
// invitation's update), or the one named in brackets in the subject. Never a guess:
// an email filed with the wrong company would be shared with the wrong people.

/** The company the email is for, or null when that isn't certain. */
export function chooseCompany(
  companies: readonly SenderCompany[],
  subject: string | null,
): string | null {
  if (companies.length === 1) return companies[0]?.workspaceId ?? null;
  const known = companies.filter((company) => company.known);
  if (known.length > 0) return onlyOne(known);
  const tags = bracketed(subject ?? '');
  return onlyOne(companies.filter((company) => tags.has(company.name.toLowerCase())));
}

const onlyOne = (companies: readonly SenderCompany[]): string | null =>
  companies.length === 1 ? (companies[0]?.workspaceId ?? null) : null;

/** "[Acme] Launch" → {"acme"}. */
const bracketed = (subject: string): Set<string> =>
  new Set(
    [...subject.matchAll(/\[([^\]]+)\]/g)].map((match) => (match[1] ?? '').trim().toLowerCase()),
  );
