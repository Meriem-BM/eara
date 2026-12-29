import type { SeededPerson } from '@eara/db/seed';

export interface EvalWorkspace {
  id: string;
  /** "Today" for every question and case: the day after the company's last meeting. */
  askDay: Date;
  /** The ingest snapshot key, and whether this run reused it. */
  ingest: { key: string; reused: boolean };
  byName: Map<string, SeededPerson>;
  /** Puts its memory back as it was, after a case that changed it. */
  restore(): Promise<void>;
}
