export interface LiveMeeting {
  workspaceId: string;
  /** The bot in the meeting. Null before we know it. */
  botId: string | null;
}

/** An answer Eara gave, or meant to give, in a live meeting. Times only, no words. */
export interface SpokenAnswer extends LiveMeeting {
  /**
   * `answered` was written to the end and began to be heard. `cut_off` was stopped before that
   * but after a first sound, `dropped` before any. `failed` ended in a "sorry".
   */
  outcome: 'answered' | 'cut_off' | 'dropped' | 'failed';
  askedAt: Date;
  endedAt: Date;
  /** From the end of the question to the first sound, a "one sec" included. */
  firstSoundMs: number | null;
  searchMs: number | null;
  /** From what memory found to the first words of the answer. */
  firstWordsMs: number | null;
  /** The search was slow, so Eara said "one sec". */
  saidOneSec: boolean;
  /** Null when it answered without looking anything up, or didn't get that far. */
  found: boolean | null;
}
