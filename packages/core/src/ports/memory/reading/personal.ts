import type { Episode } from '../../../domain/conversation/threads.ts';
import type { MemoryRecord } from '../../../domain/memory/records.ts';

// What is the asker's own, for their export.

export interface PersonalReading {
  /**
   * What the asker sees alone (contacts, who can't sign in, don't count): every version of
   * those records and every one of those episodes, oldest first.
   */
  listOnlyMine(): Promise<{ records: MemoryRecord[]; episodes: Episode[] }>;

  /** Episodes the asker spoke in that other members see too, oldest first. */
  listSharedEpisodesISpokeIn(): Promise<Episode[]>;
}
