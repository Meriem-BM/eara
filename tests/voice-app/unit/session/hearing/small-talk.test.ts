import { isSmallTalk } from '@voice-app/session/hearing/small-talk.ts';
import { describe, expect, it } from 'vitest';

describe('small talk', () => {
  it('needs no memory for thanks, greetings and goodbyes', () => {
    for (const line of [
      'thank you, bye.',
      'Thanks!',
      'okay cool, thanks a lot',
      'hi there',
      'see you later',
      'great, perfect',
    ]) {
      expect(isSmallTalk(line), line).toBe(true);
    }
  });

  it('searches for anything with a question or a subject in it', () => {
    for (const line of [
      'thanks, and when do we launch?',
      'okay, what does Omar owe?',
      'bye the way, who owns billing',
      'cool',
    ]) {
      expect(isSmallTalk(line), line).toBe(line === 'cool');
    }
  });

  it('never drops words in another script to find small talk', () => {
    for (const line of ['ok, 我们什么时候发布', 'thanks, Léa', 'merci, quand lançons-nous'])
      expect(isSmallTalk(line), line).toBe(false);
  });
});
