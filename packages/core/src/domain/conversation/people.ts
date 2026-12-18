import { z } from 'zod';

// Who takes part: workspace members and the contacts they talk to.

export const Scope = z
  .object({
    workspaceId: z.uuid(),
    personId: z.uuid(),
    /**
     * A room (a meeting): everyone listening, the asker included. Reads then see only
     * what every listener may see, never more than the asker alone.
     */
    listenerIds: z.array(z.uuid()).min(2).optional(),
  })
  .refine((scope) => scope.listenerIds?.includes(scope.personId) ?? true, {
    path: ['listenerIds'],
    message: 'the asker is one of the listeners',
  });
export type Scope = z.infer<typeof Scope>;

export const IdentityKind = z.enum([
  'email',
  'phone',
  'telegram',
  'whatsapp',
  'meeting_name',
  'voiceprint',
  'slack',
  'discord',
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
