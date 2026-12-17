import { EaraError } from '@eara/core';
import { type ParsedMail, simpleParser } from 'mailparser';
import type {
  EmailMessage,
  EmailOptions,
  EmailPerson,
  ParsedEmail,
} from '../../common/types/email.ts';
import { splitForwarded } from './forwarded.ts';
import {
  authResultsOf,
  calendarOf,
  isAutomated,
  peopleOf,
  subjectOf,
  threadIdsOf,
} from './headers.ts';

/** Raw mail (RFC 822) as we use it: who wrote what, on which thread. */
export async function parseInboundEmail(raw: Buffer, options: EmailOptions): Promise<ParsedEmail> {
  const mail = await simpleParser(raw, { skipHtmlToText: false });
  const { messageId, date, sender } = required(mail);
  const domain = sender.email.split('@')[1] ?? '';
  const from = { person: sender, verified: options.senderVerified(authResultsOf(mail), domain) };
  const { note, messages } = messagesOf(mail.text ?? '', from, date);

  const references = threadIdsOf(mail);
  const to = peopleOf(mail.to);
  const cc = peopleOf(mail.cc);
  const isPerson = ({ email }: EmailPerson) => !options.isOurs(email);
  const onThread = [...to, ...cc].map(({ email }) => email);
  return {
    messageId,
    threadId: references[0] ?? messageId,
    references,
    automated: isAutomated(mail),
    from,
    note,
    oursOnThread: [...new Set(onThread.filter((email) => options.isOurs(email)))],
    subject: subjectOf(mail),
    to: to.filter(isPerson),
    cc: cc.filter(isPerson),
    messages,
    calendar: calendarOf(mail),
  };
}

function required({ messageId, date, from }: ParsedMail) {
  const { name, address = '' } = from?.value[0] ?? {};
  if (messageId === undefined || date === undefined || !/^[^\s>]+@[^\s>]+$/.test(address)) {
    throw new EaraError('invalid_input', 'Email needs a Message-ID, a Date and a From address');
  }
  const email = address.toLowerCase();
  return { messageId, date, sender: { name: name || email, email } };
}

/** What the sender wrote, then the message they forward, if any. Never empty. */
function messagesOf(
  text: string,
  from: ParsedEmail['from'],
  sentAt: Date,
): { note: string; messages: EmailMessage[] } {
  const { note, forwarded } = splitForwarded(text);
  const own = { sender: from.person, verified: from.verified, at: sentAt, text: note };
  if (forwarded === null) return { note, messages: [own] };
  const original = {
    sender: forwarded.sender,
    // The forwarder vouches for what they forwarded, not for who wrote it.
    verified: false,
    at: forwarded.at ?? sentAt,
    text: forwarded.text,
  };
  return { note, messages: note === '' ? [original] : [own, original] };
}
