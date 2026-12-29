/** Languages whose month names are read. Any locale the runtime knows can be added. */
export const LOCALES = [
  'en',
  'fr',
  'de',
  'es',
  'it',
  'pt',
  'nl',
  'sv',
  'da',
  'nb',
  'fi',
  'pl',
  'cs',
  'sk',
  'hu',
  'ro',
  'tr',
  'el',
  'ru',
  'uk',
  'bg',
  'ar',
  'he',
  'hi',
  'id',
  'ms',
  'vi',
  'th',
];

export const MONTH_STYLES: ReadonlyArray<'long' | 'short'> = ['long', 'short'];

export const TIME = /(?<!\d)(\d{1,2})[:h.](\d{2})(?::\d{2})?\s*([ap])?\.?\s*m?\b/iu;

/** Afternoon and morning, in the scripts that write it apart from the time ("下午4:15"). */
export const PM = /下午|午後|오후|μ\.\s?μ\.|(?<!\p{L})م(?!\p{L})/u;

export const AM = /上午|午前|오전|π\.\s?μ\.|(?<!\p{L})ص(?!\p{L})/u;

export const YEAR = /(?<!\d)(\d{4})(?!\d)/u;

export const CJK = /(\d{4})\s*[年년]\s*(\d{1,2})\s*[月월]\s*(\d{1,2})/u;
