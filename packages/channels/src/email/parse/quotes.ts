import EmailReplyParser from 'email-reply-parser';

// What a reply quotes is an earlier message: it either arrived on its own or was
// already stored, so it is dropped rather than remembered twice. The parser knows the
// quote headers of the common mail clients in many languages ("On … wrote:", "Le … a
// écrit :", "Am … schrieb …:") and the quoted lines under them. Only those go: a signature,
// a "---" line and a P.S. after it are the person's own words, and stay.

const replies = new EmailReplyParser();

export function stripQuotedHistory(text: string): string {
  return replies
    .read(text.replace(/\r\n/g, '\n'))
    .getFragments()
    .filter((fragment) => !fragment.isQuoted())
    .map((fragment) => fragment.getContent())
    .join('\n')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('>'))
    .join('\n')
    .trim();
}
