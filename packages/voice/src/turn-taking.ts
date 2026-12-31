import type { FloorLimits } from './common/limits.ts';
import { isFiller } from './hearing/lines.ts';
import type { NameMatcher } from './hearing/name.ts';
import type { FloorAction, FloorEvent, Listeners } from './types/hearing.ts';

// When the assistant may talk. Speech models can't tell from mixed audio who is talking, so this
// decides from speaker events and from how long someone talked over it. It only decides, and the
// conversation acts.

type State = { kind: 'listening' } | { kind: 'hasFloor'; addresser: string; lastActivity: number };

export function createFloor(
  limits: Pick<FloorLimits, 'yieldAfterMs' | 'interruptAfterMs'>,
  name: Pick<NameMatcher, 'isAddressed' | 'isDismissal' | 'isForSomeoneElse' | 'saysStop'>,
  listeners: Listeners['kind'],
) {
  /** With one person, every line is for the assistant, so nobody opens or closes anything. */
  const alwaysOpen = listeners === 'one-to-one';
  let state: State = { kind: 'listening' };
  let agentSpeaking = false;
  /** What came over the assistant since it started to speak. Both together are an interruption. */
  let over = { sound: false, words: false };
  const speaking = new Set<string>();

  const isOpen = () => alwaysOpen || state.kind === 'hasFloor';

  const open = (addresser: string, now: number): FloorAction[] => {
    if (alwaysOpen) return [];
    state = { kind: 'hasFloor', addresser, lastActivity: now };
    return [{ kind: 'open', addresser }];
  };
  const close = (): FloorAction[] => {
    state = { kind: 'listening' };
    return [{ kind: 'close' }];
  };
  const stopSpeaking = (): FloorAction[] => (agentSpeaking ? [{ kind: 'stopSpeaking' }] : []);

  /** A noise has no words, and an "mm-hm" doesn't ask it to stop. */
  function heardOver(part: Partial<typeof over>): FloorAction[] {
    if (!agentSpeaking) return [];
    over = { ...over, ...part };
    return over.sound && over.words ? stopSpeaking() : [];
  }

  function onLine(event: Extract<FloorEvent, { kind: 'line' }>, now: number): FloorAction[] {
    // Also before the answer is heard: it may still be on its way.
    if ((isOpen() || agentSpeaking) && name.saysStop(event.text)) {
      // With its name, they are done with it. A "wait" may only make room for the next question.
      const isDone = state.kind === 'hasFloor' && event.final && name.isDismissal(event.text);
      return [{ kind: 'toldToStop' }, ...(isDone ? close() : [])];
    }
    const isInterruption = event.text.trim() !== '' && !isFiller(event.text);
    return [...(isInterruption ? heardOver({ words: true }) : []), ...whoseTurn(event, now)];
  }

  function whoseTurn(event: Extract<FloorEvent, { kind: 'line' }>, now: number): FloorAction[] {
    if (alwaysOpen) return [];
    if (event.final && name.isDismissal(event.text)) {
      // An answer on its way isn't wanted any more either.
      return state.kind === 'hasFloor' ? [{ kind: 'toldToStop' }, ...close()] : [];
    }
    if (state.kind === 'hasFloor' && event.speakerId === state.addresser) {
      state.lastActivity = now;
      return [];
    }
    if (name.isAddressed(event.text, event.final)) {
      if (state.kind === 'hasFloor' && state.addresser === event.speakerId) return [];
      return open(event.speakerId, now);
    }
    // Whoever asked may answer their colleague now, and not the assistant.
    if (state.kind === 'hasFloor' && event.final && name.isForSomeoneElse(event.text)) {
      state = { kind: 'listening' };
      return [{ kind: 'release' }];
    }
    return [];
  }

  function onSpeech(event: Extract<FloorEvent, { kind: 'speech' }>, now: number): FloorAction[] {
    if (event.speaking) speaking.add(event.speakerId);
    else speaking.delete(event.speakerId);
    if (state.kind === 'hasFloor' && event.speakerId === state.addresser) state.lastActivity = now;
    return [];
  }

  function onTick(now: number): FloorAction[] {
    if (state.kind !== 'hasFloor' || agentSpeaking || speaking.has(state.addresser)) return [];
    return now - state.lastActivity >= limits.yieldAfterMs ? close() : [];
  }

  return {
    isOpen,

    isFree: (): boolean => !isOpen() && !agentSpeaking,

    mayAnswer: (speakerId: string): boolean =>
      !agentSpeaking &&
      (alwaysOpen || (state.kind === 'hasFloor' && state.addresser === speakerId)),

    handle: (event: FloorEvent, at: Date): FloorAction[] => {
      const now = at.getTime();
      switch (event.kind) {
        case 'line':
          return onLine(event, now);
        case 'speech':
          return onSpeech(event, now);
        case 'talkedOver':
          return heardOver({ sound: event.voicedMs >= limits.interruptAfterMs });
        case 'addressedByCheck':
          if (state.kind === 'hasFloor') return [];
          return open(event.speakerId, now);
        case 'spokeTo':
          return open(event.speakerId, now);
        case 'agentSpeaking':
          agentSpeaking = event.speaking;
          over = { sound: false, words: false };
          if (state.kind === 'hasFloor') state.lastActivity = now;
          return [];
        case 'tick':
          return onTick(now);
      }
    },
  };
}
