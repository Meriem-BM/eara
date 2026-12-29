export type ForgetRequest =
  | {
      kind: 'memories';
      recordIds: readonly string[];
      /** Words from the asker's own private messages, whether we have read them yet or not. */
      words: readonly string[];
      /** The messages that asked for this. They repeat the words, so they are erased too. */
      askedWith?: readonly string[];
    }
  /** The whole meeting or email thread that this record or excerpt came from. */
  | { kind: 'conversation'; itemId: string };

/** What would be forgotten, shown to the asker before they say yes. */
export type ForgetPreview =
  | { kind: 'memories'; texts: string[] }
  | { kind: 'conversation'; title: string | null; startedAt: Date | null };

export interface ForgetResult {
  /** They can still see an earlier version that they aren't allowed to forget. */
  stillKnown: boolean;
}

export interface DeleteResult {
  threadId: string;
  episodes: number;
  /** Memories that are gone. */
  retracted: number;
  /** Memories that stay, because they were also said somewhere else. */
  detached: number;
  /** Earlier versions that are current again. */
  reopened: number;
}

export interface ExpiryResult {
  episodes: number;
  /** Questions people asked, with their answers. */
  answers: number;
}
