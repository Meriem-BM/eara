// The pieces of "<keyword>: <value>" patterns, for keywords in any script.

/** Letters of any script bound a word. A "_" may come before (OPENAI_API_KEY=). */
export const WORD_START = '(?<![\\p{L}\\p{N}])';

export const WORD_END = '(?![\\p{L}\\p{N}])';

/** Bold, italics or code, as chats write them. */
const MARKUP = '[*_~`]{0,3}';

/** A colon or equals sign, the CJK one too, with the quotes and markup around it. */
export const COLON = `${MARKUP}["'“”]?\\s*[:=：]${MARKUP}\\s*${MARKUP}["'“”]?`;

/** Not a value already replaced. */
export const NOT_REMOVED = '(?!\\[removed)';

/** Punctuation that ends a sentence, not a value. Tried once a run, or a long run is slow. */
export const TRAILING = /(?<![.!?)"'»。！？])[.!?)"'»。！？]+$/u;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** An alternation, longest first so "secret key" wins over "secret". "api key" also matches "api_key". */
export const keywords = (words: readonly string[]): string =>
  [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => escaped(word).replace(/[ -]/g, '[\\s_-]?'))
    .join('|');
