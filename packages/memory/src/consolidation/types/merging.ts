export type MergeKind = 'people' | 'topics';

/** Two people or two topics, as the owner named them. When merging, the real one comes last. */
export interface MergeRequest {
  kind: MergeKind;
  names: readonly [string, string];
}

/** Exactly which two, so that nothing else changes once the owner says yes. */
export interface MergePair {
  kind: MergeKind;
  duplicateId: string;
  realId: string;
}

/** What would change, shown to the owner before they say yes. */
export interface MergePreview {
  pair: MergePair;
  duplicate: string;
  real: string;
  /** The real one can sign in, so what they see changes. */
  realIsMember: boolean;
}
