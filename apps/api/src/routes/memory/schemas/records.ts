import { RecordKind } from '@eara/core';
import { z } from 'zod';

export const RecordsQuery = z.object({
  kind: RecordKind.optional(),
  entity: z.string().trim().min(1).max(200).optional(),
  includeHistory: z.enum(['true', 'false']).optional(),
});

/** The asker's calendar day: only they know their timezone. */
export const CountsQuery = z.object({ today: z.iso.date() });

export const RecordId = z.uuid();
