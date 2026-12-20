// Secrets someone pastes into a message: found by pattern, and by checksum where a
// number has one, then replaced by a fixed marker. Only the kind is ever reported, never
// what was removed. When unsure it removes: a false alarm costs a sentence, a miss leaks.

import type { SensitiveKind } from '@eara/core';

interface Span {
  start: number;
  end: number;
  kind: SensitiveKind;
}

const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;
const API_KEYS = [
  // Not a name made of short lowercase words (re_index_all_documents, sk-learn-pipeline-…):
  // a key always has a long random run (sk-or-v1-<64 hex>), a name never does.
  /\b(?:sk-|sk_live_|sk_test_|rk_live_|pk_live_|re_|whsec_)(?![a-z0-9]{1,15}(?:[_-][a-z0-9]{1,15}){2,}\b)[A-Za-z0-9_-]{20,}/g,
  /\b(?:ghp_|gho_|ghs_|ghu_|github_pat_)[A-Za-z0-9_]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}/g,
];
const JWT = /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const CARD = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}/g;
// The value only: "password: [removed: password]". A pin is 4 to 8 digits. With "is"
// ("est"), and after "pwd", only a value with a digit or a symbol counts: "the password is
// expired." keeps its word, and "pwd: /home/sara" is a folder.
const PASSWORD =
  /\b(password|passwd|pwd|passcode|mot de passe|mdp|pin)(\s*[:=]\s*|\s+(?:is|est)\s+)((?!\[removed)[^\s,;]+)/gi;
const TRAILING = /[.!?)"'»]+$/;
// Card networks start with these; an ID number that passes Luhn (a SIRET, an IMEI) mostly doesn't.
const CARD_PREFIX = /^(?:4|5[1-5]|2[2-7]|3[47]|6)/;
const NOT_A_CARD = /\b(?:siret|siren|imei)\W*$/i;

const spansOf = (pattern: RegExp, text: string, kind: SensitiveKind): Span[] =>
  [...text.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    kind,
  }));

function luhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

function ibanValid(compact: string): boolean {
  const moved = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const char of moved) {
    const value = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

const cards = (text: string): Span[] =>
  spansOf(CARD, text, 'card').filter(({ start, end }) => {
    const digits = text.slice(start, end).replace(/\D/g, '');
    const before = text.slice(Math.max(0, start - 12), start);
    return (
      CARD_PREFIX.test(digits) &&
      !NOT_A_CARD.test(before) &&
      !/^(\d)\1+$/.test(digits) &&
      luhn(digits)
    );
  });

/** An IBAN may run into the words after it: the longest prefix ending on a word that checks. */
function ibans(text: string): Span[] {
  return spansOf(IBAN, text, 'iban').flatMap((span) => {
    for (let end = span.end; end - span.start >= 15; end -= 1) {
      const atWordEnd = end === text.length || !/[A-Z0-9]/.test(text[end] ?? '');
      const compact = text.slice(span.start, end).replace(/ /g, '');
      if (atWordEnd && compact.length >= 15 && ibanValid(compact)) return [{ ...span, end }];
    }
    return [];
  });
}

const passwords = (text: string): Span[] =>
  [...text.matchAll(PASSWORD)].flatMap((match) => {
    const keyword = (match[1] ?? '').toLowerCase();
    const joiner = match[2] ?? '';
    const sentence = !/[:=]/.test(joiner);
    // In a sentence, its full stop isn't part of the value; after a colon it may be.
    const value = sentence ? (match[3] ?? '').replace(TRAILING, '') : (match[3] ?? '');
    if (value === '') return [];
    if (keyword === 'pin' && !/^\d{4,8}$/.test(value)) return [];
    const strict = keyword === 'pwd' || sentence;
    if (strict && !/[\d\W_]/.test(value)) return [];
    if (keyword === 'pwd' && /^[/~]/.test(value)) return [];
    const start = match.index + (match[1] ?? '').length + joiner.length;
    return [{ start, end: start + value.length, kind: 'password' }];
  });

export function redactSensitive(text: string): { text: string; kinds: SensitiveKind[] } {
  // In order of trust: a span an earlier finder claimed isn't claimed again.
  const found = [
    ...spansOf(PRIVATE_KEY, text, 'private_key'),
    ...API_KEYS.flatMap((pattern) => spansOf(pattern, text, 'api_key')),
    ...spansOf(JWT, text, 'token'),
    ...cards(text),
    ...ibans(text),
    ...passwords(text),
  ];
  const claimed: Span[] = [];
  for (const span of found) {
    if (claimed.some((other) => span.start < other.end && other.start < span.end)) continue;
    claimed.push(span);
  }
  if (claimed.length === 0) return { text, kinds: [] };
  claimed.sort((a, b) => a.start - b.start);
  let out = '';
  let from = 0;
  for (const span of claimed) {
    out += `${text.slice(from, span.start)}[removed: ${span.kind}]`;
    from = span.end;
  }
  return { text: out + text.slice(from), kinds: claimed.map((span) => span.kind) };
}
