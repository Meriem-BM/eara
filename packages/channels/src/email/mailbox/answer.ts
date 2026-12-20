import type { EaraMailboxDeps, MemberEmail } from '../../common/types/mailbox.ts';
import { formatAnswer } from '../../common/utils/format-answer.ts';
import { privateReply, replyAll } from './compose.ts';

const CANT_SHARE_HERE = "I can't share that here; I've sent you what I know.";
const COULD_NOT_ANSWER = "I couldn't answer this just now. Please ask me again.";

/**
 * On the thread, the answer may use only what everyone on it may see (a room scope).
 * When that leaves nothing but the asker alone knows something, the thread hears
 * that, and the asker gets it privately. Bcc'd mail, and a thread with someone memory
 * can't place, are answered to the asker alone.
 */
export async function answerEmail(deps: EaraMailboxDeps, opened: MemberEmail): Promise<void> {
  const { email, scope, eara } = opened;
  const asked = { question: email.note, threadRef: email.threadId, subject: email.subject };
  const onThread = { ...asked, key: `${email.messageId}:thread` };
  const toAskerAlone = { ...asked, key: `${email.messageId}:asker` };
  const toThread = (text: string) => deps.sender.send(replyAll(email, eara, text));
  const toAsker = (text: string) => deps.sender.send(privateReply(email, eara, text));

  const listenerIds = await listenersOf(deps, opened);
  if (listenerIds === null) {
    await toAsker(formatAnswer(await deps.answer(scope, toAskerAlone), 'email'));
    return;
  }
  if (listenerIds.length === 1) {
    await toThread(formatAnswer(await deps.answer(scope, toAskerAlone), 'email'));
    return;
  }
  const shared = await deps.answer({ ...scope, listenerIds }, onThread);
  const own = shared.abstained ? await deps.answer(scope, toAskerAlone) : null;
  if (own === null || own.abstained) {
    await toThread(formatAnswer(shared, 'email'));
    return;
  }
  await toThread(CANT_SHARE_HERE);
  await toAsker(formatAnswer(own, 'email'));
}

/** Everyone who would read an answer on the thread; null when it can't go there. */
async function listenersOf(
  deps: EaraMailboxDeps,
  { email, scope, eara }: MemberEmail,
): Promise<string[] | null> {
  const bcc = !email.oursOnThread.includes(eara.address);
  if (bcc) return null;
  const others = [...email.to, ...email.cc].filter(
    (person) => person.email !== email.from.person.email,
  );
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
