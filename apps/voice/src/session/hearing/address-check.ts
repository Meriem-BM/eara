import type { AddressChecker } from '@eara/core';
import { ADDRESS_CHECK } from '../../common/constants/limits.ts';
import { errorKind } from '../../common/log.ts';
import { wordCount } from '../../common/text.ts';
import type { MeetingLog } from '../../common/types/log.ts';
import { isFiller } from './small-talk.ts';

// The name matcher misses a badly misheard name ("Dira, can you…"), so a model reads
// the line with what was said before it.

interface SpokenLine {
  speakerId: string;
  text: string;
  at: number;
}

export function createAddressCheck(checker: AddressChecker, log: MeetingLog) {
  let lines: SpokenLine[] = [];

  function joinedWithPrevious(speakerId: string, text: string): string {
    const previous = lines.at(-1);
    const continues =
      previous !== undefined &&
      previous.speakerId === speakerId &&
      Date.now() - previous.at < ADDRESS_CHECK.joinWithinMs &&
      wordCount(previous.text) <= ADDRESS_CHECK.joinMaxWords;
    return continues ? `${previous.text} ${text}` : text;
  }

  return {
    /** Call after `lineForEara`, so a line is never its own context. */
    remember: (speakerId: string, text: string): void => {
      lines = [...lines, { speakerId, text, at: Date.now() }].slice(-ADDRESS_CHECK.rememberedLines);
    },

    lineForEara: async (speakerId: string, text: string): Promise<string | null> => {
      if (isFiller(text)) return null;
      const line = joinedWithPrevious(speakerId, text);
      if (wordCount(line) < ADDRESS_CHECK.minWords) return null;

      const startedAt = Date.now();
      try {
        const addressed = await checker.check({ recent: lines.map((said) => said.text), line });
        log('address checked', { addressed, ms: Date.now() - startedAt });
        return addressed ? line : null;
      } catch (error) {
        log('address check failed', errorKind(error));
        return null;
      }
    },
  };
}
