import type { AddressObject, ParsedMail } from 'mailparser';
import type { EmailPerson } from '../../common/types/email.ts';

/** The Authentication-Results values, top first, each on one line. */
export const authResultsOf = (mail: ParsedMail): string[] =>
  mail.headerLines
    .filter((header) => header.key === 'authentication-results')
    .map((header) => header.line.replace(/^[^:]*:\s*/, '').replace(/\r?\n\s+/g, ' '));

export function peopleOf(field: AddressObject | AddressObject[] | undefined): EmailPerson[] {
  const objects = field === undefined ? [] : [field].flat();
  return objects
    .flatMap((object) => object.value)
    .flatMap(({ name, address }) => {
      if (address === undefined) return [];
      const email = address.toLowerCase();
      return [{ name: name || email, email }];
    });
}

/** The thread's Message-IDs, oldest first. */
export function threadIdsOf({ references = [] }: ParsedMail): string[] {
  const ids = typeof references === 'string' ? references.split(/\s+/) : references;
  return ids.filter((id) => id !== '');
}

/** "Re: Fwd: Budget review" → "Budget review". */
export function subjectOf({ subject = '' }: ParsedMail): string | null {
  const cleaned = subject.replace(/^\s*((re|fwd?|aw|wg)\s*:\s*)+/i, '').trim();
  return cleaned === '' ? null : cleaned;
}

const AUTOMATED_PRECEDENCE = new Set(['bulk', 'list', 'junk', 'auto_reply']);

/** Auto-Submitted other than "no", or a bulk/list/auto-reply Precedence. */
export function isAutomated(mail: ParsedMail): boolean {
  const autoSubmitted = headerText(mail, 'auto-submitted');
  return (
    (autoSubmitted !== '' && autoSubmitted !== 'no') ||
    AUTOMATED_PRECEDENCE.has(headerText(mail, 'precedence'))
  );
}

/** A header as plain lowercase text: mailparser gives structured values for some. */
function headerText(mail: ParsedMail, name: string): string {
  const header: unknown = mail.headers.get(name);
  const value =
    typeof header === 'object' && header !== null && 'value' in header ? header.value : header;
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** The first invitation it carries: a text/calendar part, or an .ics file. */
export function calendarOf({ attachments }: ParsedMail): string | null {
  const part = attachments.find(
    ({ contentType, filename }) =>
      contentType === 'text/calendar' ||
      contentType === 'application/ics' ||
      filename?.toLowerCase().endsWith('.ics') === true,
  );
  return part === undefined ? null : part.content.toString('utf8');
}
