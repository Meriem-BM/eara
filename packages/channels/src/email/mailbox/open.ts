import type {
  EaraMailboxDeps,
  MailOutcome,
  MemberEmail,
  OutsiderEmail,
  RefusedEmail,
} from '../../common/types/mailbox.ts';
import { parseInboundEmail } from '../parse/parse.ts';

/** The email, which assistant it reached, and the member who sent it; else why not. */
export async function openEmail(
  deps: EaraMailboxDeps,
  emailId: string,
): Promise<MemberEmail | OutsiderEmail | RefusedEmail> {
  const received = await deps.resend.receivedEmail(emailId);
  const reached = await assistantReached(deps, received.recipients);
  if (reached === null) return refused('unknown_address');
  const { address, workspaceId } = reached;

  const email = await parseInboundEmail(received.raw, {
    isOurs: (candidate) => candidate === address,
    senderVerified: () => received.dmarcPass,
  });
  const sender = email.from.person.email;
  if (!email.from.verified || sender === address) return refused('unverified');

  const personId = await deps.members.findMember(workspaceId, sender);
  if (personId === null) {
    // Someone outside the company may still move or cancel a meeting they organize.
    const { calendar } = email;
    return calendar === null
      ? refused('not_member')
      : { from: 'outsider', email, calendar, workspaceId };
  }
  const scope = { workspaceId, personId };
  return { from: 'member', email, scope, eara: { ...(await deps.identity(scope)), address } };
}

const refused = (outcome: MailOutcome): RefusedEmail => ({ from: 'refused', outcome });

/** The first delivery address that belongs to an assistant, and its workspace. */
async function assistantReached(
  { assistants }: EaraMailboxDeps,
  recipients: readonly string[],
): Promise<{ address: string; workspaceId: string } | null> {
  for (const address of recipients) {
    const workspaceId = await assistants.workspaceForAddress(address);
    if (workspaceId !== null) return { address, workspaceId };
  }
  return null;
}
