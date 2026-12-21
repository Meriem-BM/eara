// The pieces of "<keyword>: <value>" patterns, for keywords in any script.

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** An alternation, longest first so "secret key" wins over "secret"; "api key" = "api_key". */
export const keywords = (words: readonly string[]): string =>
  [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => escaped(word).replace(/[ -]/g, '[\\s_-]?'))
    .join('|');

/** Letters of any script bound a word; a "_" may come before (OPENAI_API_KEY=). */
export const WORD_START = '(?<![\\p{L}\\p{N}])';
export const WORD_END = '(?![\\p{L}\\p{N}])';
/** A colon or equals sign, the CJK full-width colon too; JSON and code quote around it. */
export const COLON = `["'“”]?\\s*[:=：]\\s*["'“”]?`;
/** Not a value already replaced. */
export const NOT_REMOVED = '(?!\\[removed)';
/** Punctuation that ends a sentence, not a value. */
export const TRAILING = /[.!?)"'»。！？]+$/u;
