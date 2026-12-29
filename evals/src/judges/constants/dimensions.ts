export const DIMENSIONS = ['correct', 'complete', 'relevant', 'faithful'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
