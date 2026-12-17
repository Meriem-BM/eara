import { z } from 'zod';

// What the dashboard shows about the people in a workspace and the channels of the
// person looking at it.

/** A member of the workspace, as their teammates see them. */
export const MemberView = z.object({
  personId: z.uuid(),
  name: z.string(),
  role: z.enum(['owner', 'admin', 'member']),
  /** Whether they linked a Telegram chat, so they can ask and get briefings there. */
  telegram: z.boolean(),
  /** The person asking. */
  you: z.boolean(),
  joinedAt: z.iso.datetime(),
});
export type MemberView = z.infer<typeof MemberView>;

export const Members = z.array(MemberView);
export type Members = z.infer<typeof Members>;

/** The asker's own channels: what they already linked. */
export const MyChannels = z.object({
  telegram: z.boolean(),
  /** Whether they have a forwarding address; the address itself is shown once, when made. */
  emailForwarding: z.boolean(),
});
export type MyChannels = z.infer<typeof MyChannels>;
