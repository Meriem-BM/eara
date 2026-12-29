import EmailReplyParser from 'email-reply-parser';

// What a reply quotes was already stored, so it's dropped. Only that goes: a signature, a "---"
// line and a P.S. are the person's own words.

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
