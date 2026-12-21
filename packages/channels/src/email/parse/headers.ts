import type { AddressObject, ParsedMail } from 'mailparser';
import type { EmailPerson } from '../../common/types/email.ts';

/** The Authentication-Results values, top first, each on one line. */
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
/**
 * "Re:" and "Fwd:" as mail clients write them in other languages: Antw (Dutch), AW and WG
 * (German), TR (French), RV and RE (Spanish), RES and ENC (Portuguese), SV and VS (Nordic),
 * ODP (Polish), YNT and İLT (Turkish), ΑΠ and ΠΡΘ (Greek), Отв and Пересл (Russian),
 * رد (Arabic), השב and הועבר (Hebrew), 回复 and 转发 (Chinese), 返信 and 転送 (Japanese),
 * 회신 and 전달 (Korean). The full-width colon is a colon too. No two unbounded runs of
 * spaces sit side by side: a subject is anyone's to write, and must not stall the parser.
 */
const PREFIX =
  /^\s*((re|fwd?|aw|wg|antw|doorst|tr|rv|res|enc|sv|vs|vb|odp|pd|ynt|i̇lt|ilt|απ|σχετ|πρθ|отв|пересл|fw|رد|השב|הועבר|回复|回覆|答复|转发|轉寄|返信|転送|회신|답장|전달)\s*(?:\[\d+\]\s*)?[:：]\s*)+/iu;

export function subjectOf({ subject = '' }: ParsedMail): string | null {
  const cleaned = subject.replace(PREFIX, '').trim();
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
