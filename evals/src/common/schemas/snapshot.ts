import { z } from 'zod';
import type { WorkspaceSnapshot } from '../types/database.ts';

export const Snapshot = z.object({
  workspaceId: z.uuid(),
  tables: z.record(z.string(), z.array(z.unknown())),
}) satisfies z.ZodType<WorkspaceSnapshot>;
