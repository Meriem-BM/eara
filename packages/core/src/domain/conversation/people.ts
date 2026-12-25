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

/** What someone may do in the workspace. */
export const Role = z.enum(['owner', 'admin', 'member']);
export type Role = z.infer<typeof Role>;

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
  /** Set for members who can log in. Null for contacts. */
  userId: z.uuid().nullable(),
  role: Role.nullable(),
  displayName: z.string().min(1),
  mergedInto: z.uuid().nullable(),
  createdAt: z.date(),
});
export type Person = z.infer<typeof Person>;
