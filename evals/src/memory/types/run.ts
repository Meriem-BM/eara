import type { CallLog } from '@eara/prompts';
import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import type { MeetingIndex } from '../../common/types/database.ts';
import type { EvalWorkspace } from '../../common/types/workspace.ts';
import type { RecordCheck } from '../../judges/types/memory.ts';
import type { MemoryQuality, RecallResult } from './quality.ts';
import type { QuestionRun } from './question.ts';

/** Hand label id → ids of the records that express it, for one ingest. */
export type EvidenceMap = Map<string, string[]>;

/** What every question needs, prepared once: the workspace, and which records hold each label. */
export interface EvalSession {
  workspace: EvalWorkspace;
  index: MeetingIndex;
  /** Null when labels weren't matched to records. */
  evidenceMap: EvidenceMap | null;
  /** What the judge said of each record. Null when it wasn't asked. */
  checks: RecordCheck[] | null;
  /** Model calls made preparing it: the ingest, and judging what it stored. */
  ingestCalls: CallLog[];
  labelJudgeCalls: CallLog[];
}

export interface PrepareOptions {
  /** Judge the hand labels against stored records when no map is saved for this ingest. */
  recall: boolean;
  /** Ingest even if a snapshot for the same inputs exists. */
  freshIngest: boolean;
}

export interface RunOptions extends PrepareOptions {
  questions: readonly EvalQuestion[];
  /** Also grade answers with the judge (the leak gate doesn't need it). */
  grade: boolean;
}

export interface RunOutput {
  runs: QuestionRun[];
  /** From the evidence map: null when there is none. */
  recall: RecallResult[] | null;
  /** Judged with the evidence map: null when there is none. */
  quality: MemoryQuality | null;
  /** True when there was no evidence map, so retrieval metrics were skipped. */
  evidenceSkipped: boolean;
  /** The ingest snapshot key, and whether this run reused it. */
  ingest: { key: string; reused: boolean };
  modelCalls: { ingest: CallLog[]; ask: CallLog[]; judge: CallLog[] };
}
