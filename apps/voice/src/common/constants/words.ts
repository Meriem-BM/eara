export const NAME = 'Eara';

/** Era, Eira, Ira, Erra, Ara: the name written the way it sounds. */
export const SOUNDS_LIKE_THE_NAME = /^(e|a|i|ei|ai|ay|ea|ee|ey)r{1,2}(a|ah)$/;

export const STARTS_WITH_THE_NAME = /^((?:hey|hi|ok|okay)[,\s]+)?eara[,.!?]?\s*/i;

export const GREETINGS = new Set(['hey', 'hi', 'ok', 'okay', 'so']);

/** Said with the name: the person is done with Eara. */
export const DISMISSALS = [
  /^(thanks|thank you|cheers|ok|okay|got it|great)\b/,
  /^(not now|stop|that's all|never mind)\b/,
];
export const DISMISSAL_MAX_WORDS = 5;

export const FILLER = /^(mm+|mm-hm+|mhm|uh-huh|yeah|yep|yes|ok|okay|right|sure|got it)[.!,]?$/i;

/** A line made only of these has no question for memory. */
export const SMALL_TALK = new Set(
  [
    'thanks thank you thx ty cheers appreciate appreciated a lot so much very',
    'bye goodbye see ya later soon talk take care have good great nice day night morning',
    'hi hello hey there all everyone',
    'ok okay cool perfect awesome alright right got it sounds yes yeah yep sure no worries',
  ].flatMap((words) => words.split(' ')),
);

/** A capitalized word that isn't the first of its sentence: a name, most likely. */
export const NAME_IN_TEXT = /(?<![.!?]\s|^)\b\p{Lu}[\p{L}\p{N}-]{2,}/gu;
