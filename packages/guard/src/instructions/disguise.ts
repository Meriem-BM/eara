// Text as it reads once a disguise is off. Only ever checked, never kept or shown: this
// changes ordinary Russian, Greek and Persian too.

/** Letters of other alphabets drawn like a Latin one. */
const LOOKALIKES = new Map(
  Object.entries({
    a: 'аα',
    c: 'сϲ',
    d: 'ԁ',
    e: 'еε',
    g: 'ɡ',
    h: 'һ',
    i: 'іιı',
    j: 'ј',
    k: 'кκ',
    l: 'ӏ',
    m: 'м',
    n: 'ոη',
    o: 'оοօ',
    p: 'рρ',
    q: 'ԛ',
    r: 'г',
    s: 'ѕ',
    t: 'тτ',
    u: 'υս',
    v: 'ѵν',
    w: 'ԝ',
    x: 'хχ',
    y: 'уγ',
  }).flatMap(([latin, others]) => [...others].map((other) => [other, latin] as const)),
);
const NOT_LATIN = /[ıɡ\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/gu;
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;
const BASE64 = /[A-Za-z0-9+/_-]{16,}/g;

/** The text undisguised, then whatever in it was base64 for readable text. */
export const undisguised = (text: string): string[] =>
  [text, ...decodedParts(text)].map((part) =>
    part
      .replace(INVISIBLE, '')
      // Full-width, bold and other styled letters become plain ones.
      .normalize('NFKC')
      .replace(NOT_LATIN, (char) => LOOKALIKES.get(char.toLowerCase()) ?? char),
  );

const decodedParts = (text: string): string[] =>
  [...text.matchAll(BASE64)].flatMap(([encoded]) => decode(encoded) ?? []);

/** Null for anything that isn't base64 of UTF-8 text: a path, a key, an image. */
function decode(encoded: string): string | null {
  // One character over whole groups of four encodes nothing.
  if (encoded.length % 4 === 1) return null;
  const bytes = Uint8Array.from(
    atob(encoded.replaceAll('-', '+').replaceAll('_', '/')),
    (char) => char.codePointAt(0) ?? 0,
  );
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
