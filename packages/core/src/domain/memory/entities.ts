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

export interface Entity {
  id: string;
  workspaceId: string;
  kind: EntityKind;
  canonicalName: string;
  description: string | null;
  mergedInto: string | null;
  createdAt: Date;
}
