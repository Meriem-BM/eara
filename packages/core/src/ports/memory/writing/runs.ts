// Forgetting in the agent's own log.

/** What to take out of the agent's runs: those that read these items, or hold these words. */
export interface ForgottenInRuns {
  /** Whoever's run read or cited one of these. */
  itemIds: readonly string[];
  /** Who asked to forget: their own runs that hold the words go too. */
  personId: string;
  words: readonly string[];
}

export interface RunWriting {
  /**
   * Ends every agent run in this workspace that still holds saved state, and clears it,
   * so nothing deleted comes back through a resumed run. How many.
   */
  expireAgentRuns(): Promise<number>;

  /** Takes the words out of the agent runs that read or repeated what is forgotten. */
  forgetInRuns(forgotten: ForgottenInRuns): Promise<void>;

  /**
   * Deletes questions and their answers: one person's, or `limit` of everyone's from
   * before then. How many.
   */
  deleteAgentRuns(which: { personId: string } | { before: Date; limit: number }): Promise<number>;
}
