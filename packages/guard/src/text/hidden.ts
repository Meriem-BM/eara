// Characters a reader never sees and a model may still read. Only those with no use in
// ordinary text go, so what is left can be stored and quoted: joiners stay in Persian and
// Hindi, direction marks in Arabic, and an emoji keeps what it is built from.

/** A word broken up: zero-width and soft-hyphen characters, and text shown backwards. */
const INVISIBLE = /[\u00AD\u200B\u2060-\u2064\u206A-\u206F\u202D\u202E\uFEFF]/g;
/** Joiners shape Arabic, Indic and emoji. Between Latin letters or digits they do nothing. */
const IDLE_JOINERS = /(?<=[A-Za-z0-9])[\u200C\u200D]+(?=[A-Za-z0-9])/g;
/** Invisible copies of ASCII. Their one use is the flags of England, Scotland and Wales. */
const TAGS =
  /(\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F})|[\u{E0000}-\u{E007F}]/gu;
/** One picks a character's form. More in a row, or on other scripts, can only carry data. */
const HAN_FORMS = /(?<!\p{Script=Han})[\u{E0100}-\u{E01EF}]/gu;
const EXTRA_FORMS = /(?<=[\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}])[\u{FE00}-\u{FE0F}]/gu;
/** Half of an emoji. Like a NUL, it isn't text, and the database refuses the whole message. */
const HALF_AN_EMOJI = /\p{Surrogate}/gu;
const NUL = '\u0000';

export const stripHidden = (text: string): string =>
  text
    .replaceAll(NUL, '')
    .replace(HALF_AN_EMOJI, '')
    .replace(TAGS, (_, flag: string | undefined) => flag ?? '')
    .replace(INVISIBLE, '')
    .replace(IDLE_JOINERS, '')
    .replace(HAN_FORMS, '')
    .replace(EXTRA_FORMS, '');
