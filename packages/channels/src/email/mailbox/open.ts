import { readInvitation } from '../../calendar/read.ts';
import type {
  EaraMailboxDeps,
  MailOutcome,
  MemberEmail,
  OutsiderEmail,
  RefusedEmail,
  UnsureEmail,
} from '../../common/types/mailbox.ts';
import { parseInboundEmail } from '../parse/parse.ts';
import { chooseCompany } from './company.ts';

/** The email, and the member and company it's from; else why not. */
export async function openEmail(
  deps: EaraMailboxDeps,
  emailId: string,
): Promise<MemberEmail | OutsiderEmail | UnsureEmail | RefusedEmail> {
  const { address } = deps;
  const received = await deps.resend.receivedEmail(emailId);
  if (!received.recipients.some((recipient) => recipient.toLowerCase() === address)) {
    return refused('unknown_address');
  }

  const email = await parseInboundEmail(received.raw, {
    isOurs: (candidate) => candidate === address,
    senderVerified: received.dmarcPass,
  });
  const sender = email.from.person.email;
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
