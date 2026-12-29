import type { ErasingWriting } from '@eara/core/system-store';
import type { Tx } from '../../database/scope.ts';
import { episodeErasingMethods } from './erasing-episodes.ts';
import { recordErasingMethods } from './erasing-records.ts';

// Forgetting: the rows stay so links to them still work, but their words are gone for good.

export const erasingMethods = (trx: Tx, workspaceId: string): ErasingWriting => ({
  ...recordErasingMethods(trx, workspaceId),
  ...episodeErasingMethods(trx, workspaceId),
});
