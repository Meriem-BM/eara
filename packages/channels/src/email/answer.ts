import { formatAnswer } from '../common/format-answer.ts';
import { CANT_SHARE_HERE, placeAnswer } from '../common/place-answer.ts';
import { privateReply, replyAll } from './compose.ts';
import type { EaraMailboxDeps, MemberEmail } from './types/mailbox.ts';

const COULD_NOT_ANSWER = "I couldn't answer this just now. Please ask me again.";

/** Answers on the thread, or privately what not everyone on it may see. */
export async function answerEmail(deps: EaraMailboxDeps, opened: MemberEmail): Promise<void> {
  const { email, scope, eara } = opened;
  const toThread = (text: string) => deps.sender.send(replyAll(email, eara, text));
  const toAsker = (text: string) => deps.sender.send(privateReply(email, eara, text));

  const { answer, where, heldBack } = await placeAnswer(
    scope,
    await listenersOf(deps, opened),
    (readers) =>
      deps.answer(readers, {
        question: email.note,
        threadRef: email.threadId,
        subject: email.subject,
        key: `${email.messageId}:${readers.listenerIds === undefined ? 'asker' : 'thread'}`,
      }),
  );
  if (heldBack) await toThread(CANT_SHARE_HERE);
  await (where === 'here' ? toThread : toAsker)(formatAnswer(answer, 'email'));
}

/**
 * Everyone who would read an answer on the thread. Null when it can't go there: Eara was
 * only on Bcc, or someone on it isn't a member.
 */
async function listenersOf(
  deps: EaraMailboxDeps,
  { email, scope, eara }: MemberEmail,
): Promise<string[] | null> {
  const bcc = !email.oursOnThread.includes(eara.address);
  if (bcc) return null;
  const others = [...email.to, ...email.cc]
    .map((person) => person.email)
    .filter((address) => address !== email.from.person.email);
  const ids = await deps.people(scope, others);
  const known = ids.filter((id) => id !== null);
  if (known.length < ids.length) return null;
  return [...new Set([scope.personId, ...known])].toSorted();
}

export async function apologize(
  { sender }: EaraMailboxDeps,
  { email, eara }: MemberEmail,
): Promise<void> {
  await sender.send({
    ...privateReply(email, eara, COULD_NOT_ANSWER),
    idempotencyKey: `sorry:${email.messageId}`,
  });
}
