import { z } from 'zod';
import { Role } from '../domain/conversation/people.ts';

// What the dashboard shows about the people in a workspace and the channels of the
// person looking at it.

/** A member of the workspace, as their teammates see them. */
export const MemberView = z.object({
  personId: z.uuid(),
  name: z.string(),
  role: Role,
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
  /** Whether they linked their Discord account. */
  discord: z.boolean(),
});
export type MyChannels = z.infer<typeof MyChannels>;

/** Whether this server can offer a channel and, for the owner, the settings it still needs. */
const ChannelReady = z.object({ ready: z.boolean(), missing: z.array(z.string()) });

export const CHANNEL_NAMES = [
  'telegram',
  'slack',
  'discord',
  'email',
  'meetings',
  'calendar',
  'github',
] as const;
export type ChannelName = (typeof CHANNEL_NAMES)[number];

/** GET /channels/setup. */
export const ChannelSetup = z.object({
  telegram: ChannelReady,
  slack: ChannelReady,
  discord: ChannelReady,
  email: ChannelReady,
  meetings: ChannelReady,
  calendar: ChannelReady,
  github: ChannelReady,
});
export type ChannelSetup = z.infer<typeof ChannelSetup>;

/** GET /slack: the company's Slack. Both null before the owner adds it. */
export const SlackStatus = z.object({
  teamId: z.string().nullable(),
  teamName: z.string().nullable(),
});
export type SlackStatus = z.infer<typeof SlackStatus>;
