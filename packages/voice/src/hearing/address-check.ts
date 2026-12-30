import type { VoiceLimits } from '../common/limits.ts';
import type { VoiceLog } from '../common/log.ts';
import { errorKind } from '../common/log.ts';
import { wordCount } from '../common/text.ts';
import type { AddressCheck } from '../types/hearing.ts';
import { isFiller } from './lines.ts';

// The name matcher misses a badly misheard name ("Mover, can you…"), so a model
// may read the line with what was said before it.

interface SpokenLine {
  speakerId: string;
  text: string;
  at: number;
}

export function createAddressCheck(
  /** Without one, only the name counts. */
  check: AddressCheck | undefined,
  limits: VoiceLimits['addressCheck'],
  log: VoiceLog,
) {
  let lines: SpokenLine[] = [];

  function joinedWithPrevious(speakerId: string, text: string): string {
    const previous = lines.at(-1);
    const continues =
      previous !== undefined &&
      previous.speakerId === speakerId &&
      Date.now() - previous.at < limits.joinWithinMs &&
      wordCount(previous.text) <= limits.joinMaxWords;
    return continues ? `${previous.text} ${text}` : text;
  }

  return {
    /** Call after `lineForUs`, so a line is never its own context. */
    remember: (speakerId: string, text: string): void => {
      lines = [...lines, { speakerId, text, at: Date.now() }].slice(-limits.rememberedLines);
    },

    /** The line, joined with a call just before it, or null when it isn't for the assistant. */
    lineForUs: async (speakerId: string, text: string): Promise<string | null> => {
      if (check === undefined || isFiller(text)) return null;
      const line = joinedWithPrevious(speakerId, text);
      if (wordCount(line) < limits.minWords) return null;

      const startedAt = Date.now();
      try {
        const addressed = await check({ recent: lines.map((said) => said.text), line });
        log('address checked', { addressed, ms: Date.now() - startedAt });
        return addressed ? line : null;
      } catch (error) {
        log('address check failed', errorKind(error));
        return null;
      }
    },
  };
}
