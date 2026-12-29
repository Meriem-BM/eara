// How a random value differs from words, in any language: it is ASCII, and its characters
// switch between lowercase, uppercase and digits often (lowercase words almost never do,
// about 0 to 0.05 of the time, and random keys mostly 0.3 or more), or, with digits or capitals
// in it, its characters are spread evenly (over 4 bits a character). A camelCase name
// switches often too, so it reads as random: a false alarm costs a word. A key of lowercase
// letters only reads as a word.

const RANDOM = { minLength: 16, flipRate: 0.2, bitsPerChar: 4 };

export function isRandom(value: string): boolean {
  const compact = compacted(value);
  if (compact === null) return false;
  if (flipRate(compact) >= RANDOM.flipRate) return true;
  return new Set([...compact].map(classOf)).size > 1 && entropy(compact) >= RANDOM.bitsPerChar;
}

/** Only the switching test: dates and versions spread a name's characters too. */
export function switchesLikeKey(value: string): boolean {
  const compact = compacted(value);
  return compact !== null && flipRate(compact) >= RANDOM.flipRate;
}

/** Shannon entropy, in bits a character. */
export function entropy(text: string): number {
  const counts = new Map<string, number>();
  for (const char of text) counts.set(char, (counts.get(char) ?? 0) + 1);
  let bits = 0;
  for (const count of counts.values()) {
    bits -= (count / text.length) * Math.log2(count / text.length);
  }
  return bits;
}

/** The value without separators, when it is long enough and ASCII. */
function compacted(value: string): string | null {
  const compact = value.replace(/[_.-]/g, '');
  return compact.length >= RANDOM.minLength && /^[A-Za-z0-9+/=]+$/.test(compact) ? compact : null;
}

const classOf = (char: string) => (/[a-z]/.test(char) ? 0 : /[A-Z]/.test(char) ? 1 : 2);

function flipRate(compact: string): number {
  const classes = [...compact].map(classOf);
  const flips = classes.filter((kind, index) => index > 0 && kind !== classes[index - 1]).length;
  return flips / (compact.length - 1);
}
