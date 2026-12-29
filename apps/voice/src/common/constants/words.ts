export const NAME = 'Eara';

/** Era, Eira, Ira, Erra, Ara: the name written the way it sounds. */
export const SOUNDS_LIKE_THE_NAME = /^(e|a|i|ei|ai|ay|ea|ee|ey)r{1,2}(a|ah)$/;

export const STARTS_WITH_THE_NAME = /^((?:hey|hi|ok|okay)[,\s]+)?eara[,.!?]?\s*/i;

export const GREETINGS = new Set(['hey', 'hi', 'ok', 'okay', 'so']);

/** "Era when do we launch?": what follows shows the first word was the name. */
export const ASKS = new Set(
  'who what when where why how which can could tell walk show remind'.split(' '),
);

/** "the start of a new era?": after one of these, the last word isn't a name. */
export const BEFORE_A_NOUN = new Set('a an the this that new whole different of our'.split(' '));

/** Said with the name, the person is done with Eara. "Okay" alone is, "okay, who…" isn't. */
export const DISMISSALS = [
  /^(ok|okay|got it|great)( (ok|okay|got it|great))*$/,
  /^((ok|okay|got it|great) )*(thanks|thank you|cheers|not now|stop|that's all|never mind)\b/,
];
export const DISMISSAL_MAX_WORDS = 5;

/** Drops what Eara is working on. "Thanks" doesn't. */
export const NEVER_MIND =
  /^(ok(ay)?,? |no,? |actually,? )*(never ?mind|forget (it|that)|cancel( that| it)?|don't bother)\b/i;

export const YES = /^(yes|yeah|yep|sure|ok|okay|please|please do|go ahead|do it)\b/i;

export const FILLER =
  /^(mm+|mm-?hm+|mhm+|hm+|uh-huh|yeah|yep|yes|ok|okay|right|sure|got it)[.!,]?$/i;

/** A line made only of these, with one that says stop, tells Eara to be quiet. */
export const SAYS_STOP = new Set('stop wait hold hang enough quiet pause'.split(' '));
export const AROUND_STOP = new Set(
  "eara please ok okay sorry on a one sec second minute moment that's thats it thanks thank you for now".split(
    ' ',
  ),
);

/** A line made only of these has no question for memory. */
export const SMALL_TALK = new Set(
  [
    'thanks thank you thx ty cheers appreciate appreciated a lot so much very',
    'bye goodbye see ya later soon talk take care have good great nice day night morning',
    'hi hello hey there all everyone',
    'ok okay cool perfect awesome alright right got it sounds yes yeah yep sure no worries',
  ].flatMap((words) => words.split(' ')),
);
