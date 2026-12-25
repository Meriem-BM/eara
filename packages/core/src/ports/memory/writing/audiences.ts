// Who can see what. An audience is a fixed set of people.

export interface AudienceWriting {
  /** Returns the existing set with this hash, or creates it with `newId`. */
  findOrCreateAudienceSet(
    newId: string,
    memberIds: readonly string[],
    memberHash: string,
  ): Promise<string>;

  /** Who can see it, each as the person they really are. */
  listAudienceMembers(audienceSetId: string): Promise<string[]>;

  /** Who could see what the thread held at that time. */
  listThreadViewersAt(threadId: string, at: Date): Promise<string[]>;

  /**
   * The audiences this person is in with nobody else who can sign in, or could until
   * they were removed and may still come back. Contacts don't count.
   */
  listAudiencesOnlySeenBy(personId: string): Promise<string[]>;
}
