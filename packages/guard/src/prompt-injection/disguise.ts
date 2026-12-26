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
const HEX = /\b(?:[0-9a-f]{2}){12,}\b/gi;
const URL_ENCODED = /(?:%[0-9a-f]{2})+/gi;
/** "i g n o r e", "i.g.n.o.r.e". */
const SPACED_OUT = /(?<!\p{L})\p{L}(?:[ ._*-]\p{L}(?!\p{L})){2,}/gu;
const DOTS_FOR_SPACES = /(?<=\p{L})\.(?=\p{L})/gu;

/** Encoded text can itself be encoded. Deeper than this, no model reads it either. */
const MAX_LAYERS = 2;

export interface Undisguised {
  /** The text undisguised, then whatever in it was encoded. */
  readings: string[];
  /** What was spelled one letter at a time, joined: where its words end is lost. */
  spelledOut: string[];
}

export function undisguised(text: string): Undisguised {
  const latin = layersOf(text, MAX_LAYERS).map(toLatin);
  return {
    readings: latin.map((layer) => layer.replace(SPACED_OUT, joined).replace(DOTS_FOR_SPACES, ' ')),
    spelledOut: latin.flatMap((layer) => (layer.match(SPACED_OUT) ?? []).map(joined)),
  };
}

const layersOf = (text: string, layers: number): string[] =>
  layers === 0
    ? [text]
    : [text, ...decodedParts(text).flatMap((part) => layersOf(part, layers - 1))];

const toLatin = (text: string): string =>
  text
    .replace(INVISIBLE, '')
    // Full-width, bold and other styled letters become plain ones.
    .normalize('NFKC')
    .replace(NOT_LATIN, (char) => LOOKALIKES.get(char.toLowerCase()) ?? char);

const joined = (letters: string): string => letters.replace(/\P{L}/gu, '');

function decodedParts(text: string): string[] {
  const parts = [
    ...[...text.matchAll(BASE64)].map(([encoded]) => fromBase64(encoded)),
    ...[...text.matchAll(HEX)].map(([encoded]) => fromHex(encoded)),
  ];
  const unescaped = text.replace(URL_ENCODED, (run) => fromHex(run.replaceAll('%', '')) ?? run);
  if (unescaped !== text) parts.push(unescaped);
  return parts.filter((part) => part !== null);
}

function fromBase64(encoded: string): string | null {
  // One character over whole groups of four encodes nothing.
  if (encoded.length % 4 === 1) return null;
  const bytes = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
  return readable(Uint8Array.from(bytes, (char) => char.codePointAt(0) ?? 0));
}

const fromHex = (encoded: string): string | null =>
  readable(Uint8Array.from(encoded.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16)));

/** Null for bytes that aren't UTF-8 text: a path, a key, an image. */
function readable(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
