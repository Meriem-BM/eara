import { answerEmail, apologize } from './answer.ts';
import { askWhichCompany } from './compose.ts';
import { passedOn } from './contact.ts';
import { applyOutsiderUpdate, saveInvitation } from './invitations.ts';
import { openEmail } from './open.ts';
import { remember } from './remember.ts';
import type { EaraMailboxDeps, MailOutcome, MailProgress } from './types/mailbox.ts';

// Eara's one mailbox, shared by every company. A member's email is remembered, then answered if it
// asks something. Mail from anyone else is neither stored nor answered, so nobody can fill a
// company's memory by writing to Eara.

export const NOT_STARTED: MailProgress = {
  remembered: false,
  asked: false,
  joining: false,
};

export const createEaraMailbox = (deps: EaraMailboxDeps) => ({
  /**
   * Each step done is saved, so a retry starts at the next one and nobody gets the same email
   * twice.
   */
  receive: async (
    emailId: string,
    progress: MailProgress,
    save: (progress: MailProgress, workspaceId: string) => Promise<void>,
  ): Promise<MailOutcome> => {
    const opened = await openEmail(deps, emailId);
    if (opened.from === 'refused') return opened.outcome;
    if (opened.from === 'contact') {
      await deps.sender.send(passedOn(opened.email, opened.contact, deps.address));
      return 'passed_on';
    }
    if (opened.from === 'outsider') return applyOutsiderUpdate(deps, opened);
    if (opened.from === 'unsure') {
      // An answer to an automatic reply could go back and forth forever. A calendar's own
      // invitations are automatic too, but a person sent them.
      if (opened.email.automated && opened.email.calendar === null) return 'automated';
      await deps.sender.send(askWhichCompany(opened.email, deps.address, opened.companies));
      return 'which_company';
    }

    const { email, scope, eara } = opened;
    // An invitation asks the assistant to a meeting: it isn't remembered or answered.
    const invited = await saveInvitation(deps, opened, progress, () =>
      save({ ...progress, joining: true }, scope.workspaceId),
    );
    if (invited !== null) return invited;

    if (!progress.remembered) {
      await remember(deps, scope, email);
      await save({ ...progress, remembered: true }, scope.workspaceId);
    }
    if (email.automated || email.note === '') return 'remembered';
    if (!progress.asked) {
      const { subject, note: text } = email;
      if (!(await deps.emailCheck.needsReply({ assistantName: eara.name, subject, text })))
        return 'remembered';
      await save({ ...progress, remembered: true, asked: true }, scope.workspaceId);
    }
    await answerEmail(deps, opened);
    return 'answered';
  },

  /** When answering failed for good: the asker hears so, rather than nothing. */
  apologize: async (emailId: string): Promise<void> => {
    const opened = await openEmail(deps, emailId);
    if (opened.from === 'member') await apologize(deps, opened);
  },
});
