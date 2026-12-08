import { z } from 'zod';

export const Scope = z.object({
  workspaceId: z.uuid(),
  personId: z.uuid(),
});
export type Scope = z.infer<typeof Scope>;

export const ChannelKind = z.enum([
  'meeting',
  'email',
  'telegram',
  'whatsapp',
  'slack',
  'upload',
  'phone',
]);
export type ChannelKind = z.infer<typeof ChannelKind>;

export const IdentityKind = z.enum([
  'email',
  'phone',
  'telegram',
  'whatsapp',
  'meeting_name',
  'voiceprint',
  'slack',
]);
export type IdentityKind = z.infer<typeof IdentityKind>;

export const Person = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  /** Set for members who can log in; null for contacts. */
  userId: z.uuid().nullable(),
  role: z.enum(['owner', 'admin', 'member']).nullable(),
  displayName: z.string().min(1),
  mergedInto: z.uuid().nullable(),
  createdAt: z.date(),
});
export type Person = z.infer<typeof Person>;

export const Thread = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  channel: ChannelKind,
  externalId: z.string().min(1),
  title: z.string().nullable(),
  seriesKey: z.string().nullable(),
  startedAt: z.date().nullable(),
  /** Who can see the thread: for a meeting, its attendees. */
  audienceSetId: z.uuid(),
});
export type Thread = z.infer<typeof Thread>;

/** Position of one transcript turn inside an episode, so a receipt can point to the exact second. */
export const EpisodeTurn = z.object({
  speaker: z.string().min(1),
  personId: z.uuid().nullable(),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  charStart: z.number().int().nonnegative(),
  charEnd: z.number().int().nonnegative(),
});
export type EpisodeTurn = z.infer<typeof EpisodeTurn>;

export const EpisodeMeta = z.object({
  turns: z.array(EpisodeTurn).optional(),
});
export type EpisodeMeta = z.infer<typeof EpisodeMeta>;

export const Episode = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  threadId: z.uuid(),
  channel: ChannelKind,
  authorId: z.uuid().nullable(),
  audienceSetId: z.uuid(),
  occurredAt: z.date(),
  ingestedAt: z.date(),
  content: z.string().min(1),
  contentHash: z.string().min(1),
  startMs: z.number().int().nonnegative().nullable(),
  endMs: z.number().int().nonnegative().nullable(),
  meta: EpisodeMeta,
  deletedAt: z.date().nullable(),
});
export type Episode = z.infer<typeof Episode>;
