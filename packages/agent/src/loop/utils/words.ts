/** A short reply as plain words: lowercase, curly apostrophes straightened, punctuation gone. */
export const plainWords = (message: string): string =>
  message
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^\p{L}\s'👍👎-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
