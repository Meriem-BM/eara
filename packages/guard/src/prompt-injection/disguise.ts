import {
  BASE64,
  DOTS_FOR_SPACES,
  HEX,
  INVISIBLE,
  LOOKALIKES,
  NOT_LATIN,
  SPACED_OUT,
  URL_ENCODED,
} from './constants/disguise.ts';

// Text as it reads once a disguise is off. Only ever checked, never kept or shown: this
// changes ordinary Russian, Greek and Persian too.

/** Encoded text can itself be encoded. Deeper than this, no model reads it either. */
const MAX_LAYERS = 2;

interface Undisguised {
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
