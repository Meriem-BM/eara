/** A date's UTC day: YYYY-MM-DD. */
export const day = (date: Date): string => date.toISOString().slice(0, 10);

export const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
