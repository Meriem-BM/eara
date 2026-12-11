import { z } from 'zod';

// What records are about: projects, clients, products, ...

export const EntityKind = z.enum([
  'project',
  'client',
  'product',
  'topic',
  'document',
  'team',
  'place',
]);
export type EntityKind = z.infer<typeof EntityKind>;

export const Entity = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: EntityKind,
  canonicalName: z.string().min(1),
  description: z.string().nullable(),
  mergedInto: z.uuid().nullable(),
  createdAt: z.date(),
});
export type Entity = z.infer<typeof Entity>;
