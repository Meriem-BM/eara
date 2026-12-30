import { newEmail } from '@eara/channels';
import { type AssistantStore, EaraError, type Scope, type TeamStore } from '@eara/core';
import type { HandlerDeps } from '../common/types/jobs.ts';
import type { Tell } from './tell.ts';

// Writes to one member alone: in the private chat they linked, or by email.

interface PersonalDeps {
  team: Pick<TeamStore, 'memberAddresses' | 'privateChat'>;
  assistants: Pick<AssistantStore, 'get'>;
  tell: Tell;
  email: Pick<NonNullable<HandlerDeps['email']>, 'client' | 'address'> | null;
}

export interface PersonalMessage {
  subject: string;
  text: string;
  /** What an email says instead, when it can't promise the same. */
  emailText?: string;
  /** The same key sends the email once. */
  key: string;
}

/** Someone waits for this message, so the job isn't done: it is tried again, then given up aloud. */
export const unreachable = () =>
  new EaraError('channel_unavailable', 'no chat or email reaches them');

export type Personal = ReturnType<typeof createPersonal>;

export function createPersonal({ team, assistants, tell, email }: PersonalDeps) {
  /** False when no email can be sent, or they left the company. */
  async function byEmail(member: Scope, { subject, text, emailText, key }: PersonalMessage) {
    const addresses = await team.memberAddresses(member);
    const to = addresses.find(({ personId }) => personId === member.personId);
    if (email === null || to === undefined) return false;
    const { name, company } = await assistants.get(member);
    const eara = { name, company, address: email.address };
    const message = { to: to.email, subject, text: emailText ?? text, idempotencyKey: key };
    await email.client.send(newEmail(eara, message));
    return true;
  }

  return {
    byEmail,

    /** Where it went, or null when there was no way to reach them. */
    send: async (member: Scope, message: PersonalMessage): Promise<'chat' | 'email' | null> => {
      const chat = await team.privateChat(member);
      if (chat !== null && (await tell(chat, message.text))) return 'chat';
      return (await byEmail(member, message)) ? 'email' : null;
    },
  };
}
