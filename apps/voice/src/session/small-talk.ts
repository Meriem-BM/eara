/**
 * Words that carry no question for memory: thanks, greetings, goodbyes, acknowledgements.
 * A line made only of these is answered at once, without a search or a "one sec".
 */
const SOCIAL = new Set(
  (
    'thanks thank you thx ty cheers appreciate appreciated a lot so much very ' +
    'bye goodbye see ya later soon talk take care have good great nice day night morning ' +
    'hi hello hey there all everyone ' +
    'ok okay cool perfect awesome alright right got it sounds yes yeah yep sure no worries'
  ).split(' '),
);

export function isSmallTalk(line: string): boolean {
  if (line.includes('?')) return false;
  const words = line
    .toLowerCase()
    .replace(/[^a-z'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => SOCIAL.has(word));
}
