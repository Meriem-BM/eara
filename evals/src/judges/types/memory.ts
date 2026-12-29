import type { TranscriptInput } from '@eara/core';

export interface AnswerToGrade {
  question: string;
  reference: string;
  answer: string;
  /** In the order the answer gave them. `index` is what the judge refers to. */
  citations: Array<{ index: number; itemId: string; quote: string }>;
  /** What the answer model was shown, in order. */
  shown: Array<{ id: string; type: 'record' | 'episode'; text: string }>;
}

export interface Verdict {
  verdict: boolean;
  reason: string;
}

export interface AnswerGrade {
  correct: Verdict;
  complete: Verdict;
  relevant: Verdict;
  faithful: { supported: number; claims: number; unsupported: string[] };
  citations: Array<{ index: number; supports: boolean }>;
}

export interface LabelToMatch {
  id: string;
  kind: string;
  description: string;
}

export interface RecordToMatch {
  id: string;
  kind: string;
  content: string;
}

export interface LabelMatch {
  labelId: string;
  recordIds: string[];
}

export interface RecordToCheck extends RecordToMatch {
  person: string | null;
}

export interface RecordCheck {
  recordId: string;
  true: boolean;
  rightPerson: boolean;
  reason: string;
}

/** A meeting as Eara got it: "by Friday" means nothing without its date. */
export type MeetingToCheck = Pick<TranscriptInput, 'title' | 'startedAt' | 'attendees' | 'turns'>;

export interface Judge {
  readonly version: string;
  /** The label-matching side: its results are cached per ingest under this version. */
  readonly recallVersion: string;
  gradeAnswer(input: AnswerToGrade): Promise<AnswerGrade>;
  /** Every label given, with the ids of the records that express it ([] when none). */
  matchLabels(
    labels: readonly LabelToMatch[],
    records: readonly RecordToMatch[],
  ): Promise<LabelMatch[]>;
  readonly memoryVersion: string;
  /** Each record against what was said. One the judge skipped is left out. */
  checkRecords(meeting: MeetingToCheck, records: readonly RecordToCheck[]): Promise<RecordCheck[]>;
}
