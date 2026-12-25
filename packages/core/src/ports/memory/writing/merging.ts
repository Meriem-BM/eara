// People or topics that turn out to be the same.

export interface MergingWriting {
  /** This person, and the contacts merged into them. */
  listIdsOf(personId: string): Promise<string[]>;

  /**
   * Links a contact, and the duplicates it already had, to who they really are. False when
   * that isn't possible any more: one is gone, being erased, or the duplicate can sign in.
   */
  mergePeople(duplicateId: string, realId: string): Promise<boolean>;

  /** False when they weren't merged. */
  splitPeople(duplicateId: string): Promise<boolean>;

  mergeEntities(duplicateId: string, realId: string): Promise<boolean>;

  splitEntities(duplicateId: string): Promise<boolean>;
}
