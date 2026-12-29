import { type HttpOptions, jsonOf, request } from '@eara/connect';
import { EaraError, type OutgoingEmail } from '@eara/core';
import { z } from 'zod';
import { brandedEmail } from '../email/branded.ts';
import type { BrandedEmail } from '../email/types/branded.ts';

// Inviting someone by email. Sign-up can be closed to everyone but the invited, so the link
// comes from Clerk, which then lets that address in. Clerk's own email isn't sent: Eara writes.

export interface SignUpInvitations {
  /** A link that lets this address sign up, then lands on `redirectUrl`. */
  linkFor(email: string, redirectUrl: string): Promise<string>;
}

const Invitation = z.looseObject({ url: z.url({ protocol: /^https$/ }) });

const PRIVATE = {
  title: 'Private by default.',
  text: 'Memory belongs to the people who were there. Even the account owner can’t open a conversation they weren’t part of.',
};

export function createClerkInvitations(
  options: HttpOptions & { secretKey: string },
): SignUpInvitations {
  return {
    linkFor: async (email, redirectUrl) => {
      const response = await request(options, 'https://api.clerk.com/v1/invitations', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.secretKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          email_address: email,
          redirect_url: redirectUrl,
          notify: false,
          // Inviting someone again is fine: a retry, or a lost email.
          ignore_existing: true,
        }),
      });
      if (!response?.ok) throw new EaraError('unavailable', 'clerk: invitation refused');
      const invitation = Invitation.safeParse(await jsonOf(response));
      if (!invitation.success) throw new EaraError('unavailable', 'clerk: unexpected reply');
      return invitation.data.url;
    },
  };
}

type Envelope = Pick<BrandedEmail, 'to' | 'address' | 'appUrl' | 'idempotencyKey'> & {
  /** Where the button goes. */
  link: string;
};

/** To someone whose company is about to start with Eara. */
export const companyInvitation = ({ link, ...envelope }: Envelope): OutgoingEmail =>
  brandedEmail({
    ...envelope,
    subject: 'You’re in. Come and meet Eara',
    tile: 'sky',
    headline: { start: 'You’re in. I’ll remember the', marked: 'decisions.' },
    paragraphs: [
      'Hi, I’m Eara, your team’s new AI teammate.',
      'I read the threads you share with me and remember what your team agrees on. Ask me what was decided, what changed or who promised what, and I’ll show you where the answer came from.',
    ],
    button: { label: 'Set up your team', url: link },
    steps: [
      {
        tile: 'lilac',
        character: 'memory',
        title: 'Answer six questions',
        text: 'What you do, who decides what, what matters now.',
      },
      {
        tile: 'mint',
        character: 'briefing',
        title: 'Invite your team',
        text: 'Everyone who joins gets their own private access.',
      },
      {
        tile: 'peach',
        character: 'follow-ups',
        title: 'Say hi where you already work',
        text: 'Slack, Telegram or email.',
      },
    ],
    note: PRIVATE,
    footer:
      'This invitation is for you alone and works for 30 days. Not expecting it? You can ignore this email.',
  });

interface TeamInvitation extends Envelope {
  inviter: string;
  company: string;
  /** The last day the link works. */
  worksUntil: string;
}

/** To someone whose teammate already works with Eara. */
export const teamInvitation = ({
  link,
  inviter,
  company,
  worksUntil,
  ...envelope
}: TeamInvitation): OutgoingEmail =>
  brandedEmail({
    ...envelope,
    subject: `${inviter} invited you to ${company} on Eara`,
    tile: 'mint',
    headline: { start: `${inviter} saved you a`, marked: 'seat.' },
    paragraphs: [
      `Hi, I’m Eara, the AI teammate at ${company}. ${inviter} would like you to join.`,
      'I remember what the team decides. Ask me what was agreed, what changed or who promised what, and I’ll show you where the answer came from.',
    ],
    button: { label: 'Join the team', url: link },
    note: PRIVATE,
    footer: `This invitation is for you alone and works until ${worksUntil}. Not expecting it? You can ignore this email.`,
  });
