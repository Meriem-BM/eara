export interface MeetingRecord {
  id: string;
  kind: string;
  /** Whose promise or opinion it is. Null when it is the group's, or nobody's. */
  person: string | null;
  content: string;
}

export interface MeetingIndex {
  /** record or episode id → external ids of the meetings it came from */
  sourceMeetings: Map<string, string[]>;
  /** thread id → external id */
  threadMeeting: Map<string, string>;
  /** external id → every record version sourced from that meeting */
  recordsByMeeting: Map<string, MeetingRecord[]>;
  /** Records still true today: not replaced, not taken back. */
  current: ReadonlySet<string>;
  /** record id → ids of the episodes it was extracted from */
  recordEpisodes: Map<string, string[]>;
}

export interface WorkspaceSnapshot {
  workspaceId: string;
  /** Table name → its rows as Postgres renders them in JSON. */
  tables: Record<string, unknown[]>;
}

export interface UnhelpfulRun {
  id: string;
  question: string;
  /** Where it was asked. */
  origin: string;
  /** Every name its company knows someone by. */
  names: string[];
}
