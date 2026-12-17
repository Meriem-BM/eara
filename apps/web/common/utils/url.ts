/** How a link is shown: "https://eara.ai/join/x" → "eara.ai/join/x". */
export const withoutScheme = (url: string): string => url.replace(/^https?:\/\//, '');
