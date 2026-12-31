// English only.

export const GREETINGS = new Set(['hey', 'hi', 'ok', 'okay', 'so']);

/** "Nover when do we launch?": what follows shows the first word was the name. */
export const ASKS = new Set(
  'who what when where why how which can could tell walk show remind'.split(' '),
);

/** "While it does that, Omar, are you okay with it?": a name between commas, then one of these. */
export const ASKS_THEM = new Set([
  ...ASKS,
  ...'are is do did does will would have has were was should'.split(' '),
]);

/** "the start of a new era?": after one of these, the last word isn't a name. */
export const BEFORE_A_NOUN = new Set('a an the this that new whole different of our'.split(' '));

/** Said with the name, the person is done with the assistant. "Okay" alone is, "okay, who…" isn't. */
export const DISMISSALS = [
  /^(ok|okay|got it|great)( (ok|okay|got it|great))*$/,
  /^((ok|okay|got it|great) )*(thanks|thank you|cheers|not now|stop|that's all|never mind)\b/,
];
export const DISMISSAL_MAX_WORDS = 5;

/**
 * Drops the work in progress, when it is all they said. "Cancel the meeting" is a request, and
 * "thanks" doesn't drop anything.
 */
export const NEVER_MIND =
  /^((ok|okay|no|oh|sorry|actually|please) )*(never ?mind|forget (about )?(it|that)|cancel( that| it)?|don't bother)( (that|it|then|now|please|thanks|thank you|sorry))*$/;

/** A line made only of these, with one that says yes: "Please don't" and "Okay, who…" aren't. */
export const SAYS_YES = new Set(
  'yes yeah yep yup sure ok okay please go do send sounds looks works definitely'.split(' '),
);
export const AROUND_YES = new Set(
  "ahead and it that that's would be great good perfect thanks thank you to for me note down then later after the meeting".split(
    ' ',
  ),
);

/** "Yes, note that one": a clear yes, a pause, and more. "Okay, …" is how people start anything. */
export const CLEAR_YES = new Set('yes yeah yep yup sure definitely'.split(' '));
/** With one of these, or with a question of its own, it is no yes. */
export const TAKES_IT_BACK = new Set("but except instead wait no not don't never".split(' '));
export const NEW_QUESTION = /^((and|but|so) )?(who|what|when|where|why|how|which)\b/;

/** The same for a no. */
export const SAYS_NO = new Set("no nope nah not don't never".split(' '));
export const AROUND_NO = new Set(
  "please ok okay it it's that that's thanks thank you now do need to bother worry about i'd rather fine".split(
    ' ',
  ),
);

/** Only shows that someone listens. */
export const LISTENING = /^(mm+|mm-?hm+|mhm+|hm+|uh-huh)[.!,]?$/i;

/** The same, or an answer: "yes" in a group is rarely for the assistant. */
export const FILLER =
  /^(mm+|mm-?hm+|mhm+|hm+|uh-huh|yeah|yep|yes|ok|okay|right|sure|got it)[.!,]?$/i;

/** A line made only of these, with one that says stop, tells the assistant to be quiet. */
export const SAYS_STOP = new Set('stop wait hold hang enough quiet pause'.split(' '));
export const AROUND_STOP = new Set(
  "please ok okay sorry on a one sec second minute moment that's thats it thanks thank you for now".split(
    ' ',
  ),
);

/** A line made only of these needs no search. */
export const SMALL_TALK = new Set(
  [
    'thanks thank you thx ty cheers appreciate appreciated a lot so much very',
    'bye goodbye see ya later soon talk take care have good great nice day night morning',
    'hi hello hey there all everyone',
    'ok okay cool perfect awesome alright right got it sounds yes yeah yep sure no worries',
  ].flatMap((words) => words.split(' ')),
);
