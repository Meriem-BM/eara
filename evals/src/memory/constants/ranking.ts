/** How many of the first results each ranking score looks at. */
export const KS = [1, 3, 5, 10] as const;

export type K = (typeof KS)[number];
