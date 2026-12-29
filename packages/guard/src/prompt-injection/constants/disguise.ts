/** Letters of other alphabets drawn like a Latin one. */
export const LOOKALIKES = new Map(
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

export const NOT_LATIN = /[ıɡ\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/gu;

export const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;

export const BASE64 = /[A-Za-z0-9+/_-]{16,}/g;

export const HEX = /\b(?:[0-9a-f]{2}){12,}\b/gi;

export const URL_ENCODED = /(?:%[0-9a-f]{2})+/gi;

/** "i g n o r e", "i.g.n.o.r.e". */
export const SPACED_OUT = /(?<!\p{L})\p{L}(?:[ ._*-]\p{L}(?!\p{L})){2,}/gu;

export const DOTS_FOR_SPACES = /(?<=\p{L})\.(?=\p{L})/gu;
