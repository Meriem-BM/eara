/** What memory made of the meetings: what it shouldn't have kept, replaced or misheard. */
export interface MemoryQuality {
  /** Jokes, rumours and suggestions, and the ones it remembered as facts. */
  traps: { total: number; remembered: string[] };
  /** Facts that replaced an earlier one, and those where only the new one is still current. */
  updates: { total: number; right: string[] };
  records: { total: number; wrong: string[]; wrongPerson: string[] };
}

/** How many of a meeting's hand labels memory holds. */
export interface RecallResult {
  meeting: string;
  labels: number;
  found: string[];
}
