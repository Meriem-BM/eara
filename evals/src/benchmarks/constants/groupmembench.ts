export const DOMAINS = ['Finance', 'Technology', 'Healthcare', 'Manufacturing'] as const;
export type Domain = (typeof DOMAINS)[number];

/** `private`: only who writes in a channel can see it. `open`: everyone sees every channel. */
export const ACCESS = ['private', 'open'] as const;
export type Access = (typeof ACCESS)[number];
