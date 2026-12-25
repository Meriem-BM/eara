import { type Answering, answerQuestion } from '@eara/agent';
import { createEaraMailbox, type ResendClient } from '@eara/channels';
import type { Mailbox, MailboxDeps } from '../common/types/jobs.ts';
import { orLimitReached } from './limits.ts';

/** Eara's one address: what it receives, files with the sender's company, remembers and answers. */
export function createMailbox(
  deps: MailboxDeps,
  email: { client: ResendClient; address: string },
  answering: Answering,
): Mailbox {
  const { write, read, assistants } = deps;
  return createEaraMailbox({
    address: email.address,
    resend: email.client,
    sender: email.client,
    assistants: deps.directory,
    members: deps.members,
    connections: deps.connections,
    emailCheck: deps.emailCheck,
    invites: deps.invites,
    inviters: deps.inviters,
    link: write.linkChannel,
    buffer: write.bufferMessage,
    drain: write.drainThread,
    people: read.findPeopleByEmail,
    identity: async (scope) => {
      const { name, company } = await assistants.get(scope);
      return { name, company };
    },
    answer: (scope, { threadRef, question, subject, key }) =>
      orLimitReached(
        answerQuestion(answering, {
          scope,
          surface: 'email',
          origin: 'email',
          channelRef: threadRef,
          question,
          place: { kind: 'email', name: subject },
          requestKey: `email:${key}`,
        }),
      ),
  });
}
