export const KINDS = ['Academic', 'Committee', 'Product'] as const;
export type MeetingKind = (typeof KINDS)[number];

/** The tag of a question asked by the one who wasn't there. */
export const NOT_THERE = 'not there';
