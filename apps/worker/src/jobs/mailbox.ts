import { type Answering, answerQuestion } from '@eara/agent';
import { createEaraMailbox, type ResendClient } from '@eara/channels';
import type { Mailbox, MailboxDeps } from '../common/types/jobs.ts';

/** The assistant's own address: what it receives, remembers and answers. */
export function createMailbox(
  deps: MailboxDeps,
  resend: ResendClient,
  answering: Answering,
): Mailbox {
  const { write, read, assistants } = deps;
  return createEaraMailbox({
    resend,
    sender: resend,
    assistants: deps.directory,
    members: deps.members,
    connections: deps.connections,
    asks: deps.emailAsk,
    invites: deps.invites,
    inviters: deps.inviters,
    link: write.linkChannel,
    buffer: write.bufferMessage,
    drain: write.drainThread,
    people: read.matchParticipants,
    identity: async (scope) => {
      const { name, company } = await assistants.get(scope);
      return { name, company };
    },
    answer: (scope, { threadRef, question }) =>
      answerQuestion(answering, {
        scope,
        surface: 'email',
        origin: 'email',
        channelRef: threadRef,
        question,
      }),
  });
}
