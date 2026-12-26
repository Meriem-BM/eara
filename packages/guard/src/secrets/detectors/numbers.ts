import { ibanValid, luhn } from '../../text/checksums.ts';
import { findAll } from '../redactor.ts';
import type { Detector } from '../types.ts';

/** As printed on a card, so digits beside it ("123.4111…", "… 12/26") don't hide it. */
const PRINTED_CARD =
  /(?<!\d)(?:\d{4}([ .-])\d{4}\1\d{4}\1\d{4}|\d{4}([ .-])\d{6}\2\d{5}|\d{13,19})(?!\d)/g;
/** Grouped some other way. Without dots, or two decimals side by side could pass for one. */
const ANY_CARD = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}/g;
// Card networks start with these; an ID number that passes Luhn (a SIRET, an IMEI) mostly doesn't.
const CARD_PREFIX = /^(?:4|5[1-5]|2[2-7]|3[47]|6)/;
const NOT_A_CARD = /\b(?:siret|siren|imei)\W*$/i;

/** Card numbers: a network's prefix, a passing Luhn check, not all one digit. */
export const cards: Detector = {
  name: 'cards',
  find: (text) =>
    [...findAll(PRINTED_CARD, text, 'card'), ...findAll(ANY_CARD, text, 'card')].filter(
      ({ start, end }) => {
        const digits = text.slice(start, end).replace(/\D/g, '');
        const before = text.slice(Math.max(0, start - 12), start);
        return (
          CARD_PREFIX.test(digits) &&
          !NOT_A_CARD.test(before) &&
          !/^(\d)\1+$/.test(digits) &&
          luhn(digits)
        );
      },
    ),
};

/** An IBAN may run into the words after it: the longest prefix ending on a word that checks. */
export const ibans: Detector = {
  name: 'ibans',
  find: (text) =>
    findAll(IBAN, text, 'iban').flatMap((found) => {
      for (let end = found.end; end - found.start >= 15; end -= 1) {
        const atWordEnd = end === text.length || !/[A-Z0-9]/.test(text[end] ?? '');
        const compact = text.slice(found.start, end).replace(/ /g, '');
        if (atWordEnd && compact.length >= 15 && ibanValid(compact)) return [{ ...found, end }];
      }
      return [];
    }),
};
