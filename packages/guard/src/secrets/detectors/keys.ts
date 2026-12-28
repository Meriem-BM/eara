import { isRandom, switchesLikeKey } from '../../text/randomness.ts';
import { COLON, keywords, NOT_REMOVED, TRAILING, WORD_END, WORD_START } from '../keywords.ts';
import { findAll } from '../redactor.ts';
import type { Detector } from '../types.ts';
import { IS_WORDS, SECRET_WORDS } from '../words.ts';

const PRIVATE_KEY =
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g;
// These prefixes also start ordinary names (re_index_all_documents, sk-learn-pipeline): the
// whole token is matched, then `isName` decides.
const PREFIXED_KEY =
  /\b(?:sk-|sk_live_|sk_test_|rk_live_|pk_live_|re_|whsec_)([A-Za-z0-9_-]{20,})/g;
const PROVIDER_KEYS = [
  /\b(?:ghp_|gho_|ghs_|ghu_|ghr_|github_pat_)[A-Za-z0-9_]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bxapp-\d-[A-Za-z0-9-]{10,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}/g,
];
const JWT = /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const NAMED_SECRET = new RegExp(
  `${WORD_START}(?:${keywords(SECRET_WORDS)})${WORD_END}(${COLON}|\\s+(?:${keywords(IS_WORDS)})\\s+)(${NOT_REMOVED}[^\\s,;，、"'“”<>]+)`,
  'giu',
);
/** "Authorization: Bearer <token>". */
const BEARER = /(?<![\p{L}\p{N}])bearer\s+((?!\[removed)[^\s,;"'<>]+)/giu;

/**
 * A name, not a key: lowercase pieces of at most 15 characters, at least three, and most of
 * them plain words (at least two), numbers aside. A key's pieces are random: uppercase, long,
 * or letters and digits mixed (sk-ant-api03-…, a UUID, sk-or-v1-<64 hex>).
 */
function isName(body: string): boolean {
  const pieces = body.split(/[_-]/);
  if (pieces.length < 3 || !pieces.every((piece) => /^[a-z0-9]{1,15}$/.test(piece))) return false;
  // Numbers in a name (a version, a date) count for neither side.
  const words = pieces.filter((piece) => /^[a-z]+$/.test(piece)).length;
  const numbers = pieces.filter((piece) => /^\d+$/.test(piece)).length;
  return words >= 2 && words * 2 > pieces.length - numbers;
}

export const privateKeys: Detector = {
  name: 'private_keys',
  find: (text) => findAll(PRIVATE_KEY, text, 'private_key'),
};

/** Keys behind a provider's prefix (sk-, re_, whsec_), unless the token reads as a name. */
export const prefixedKeys: Detector = {
  name: 'prefixed_keys',
  find: (text) =>
    [...text.matchAll(PREFIXED_KEY)].flatMap((match) => {
      const body = match[1] ?? '';
      if (isName(body) && !switchesLikeKey(body)) return [];
      return [{ start: match.index, end: match.index + match[0].length, kind: 'api_key' }];
    }),
};

/** Keys whose whole shape is the provider's own (GitHub, Slack, AWS, Google). */
export const providerKeys: Detector = {
  name: 'provider_keys',
  find: (text) => PROVIDER_KEYS.flatMap((pattern) => findAll(pattern, text, 'api_key')),
};

export const jwts: Detector = {
  name: 'jwts',
  find: (text) => findAll(JWT, text, 'token'),
};

/** "token: <value>", "Bearer <value>": the value, when it looks random. */
export const namedSecrets: Detector = {
  name: 'named_secrets',
  find: (text) =>
    [...text.matchAll(NAMED_SECRET), ...text.matchAll(BEARER)].flatMap((match) => {
      const raw = match.at(-1) ?? '';
      const value = raw.replace(TRAILING, '');
      if (!isRandom(value)) return [];
      const start = match.index + match[0].length - raw.length;
      return [{ start, end: start + value.length, kind: 'api_key' }];
    }),
};
