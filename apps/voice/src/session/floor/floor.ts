import { type AddressOptions, isAddressed, isDismissal } from '../hearing/name.ts';
import type { FloorAction, FloorEvent, FloorLimits } from './types.ts';

// When Eara may talk. Speech models are built for one-on-one and can't tell from mixed
// audio who is talking, so this decides from the platform's speaker events and the page's
// own voice detection. Pure: the meeting feeds events and carries out the actions.

type State =
  | { kind: 'listening' }
  | { kind: 'hasFloor'; addresser: string | null; lastActivity: number }
  | { kind: 'waitingForGap'; quietSince: number | null };

export function createFloor(limits: FloorLimits, address: AddressOptions = {}) {
  let state: State = { kind: 'listening' };
  let agentSpeaking = false;
  const speaking = new Set<string>();
  let lastQuiet = 0;

  const open = (addresser: string | null, now: number): FloorAction[] => {
    state = { kind: 'hasFloor', addresser, lastActivity: now };
    return [{ kind: 'open', addresser }];
  };
  const close = (): FloorAction[] => {
    state = { kind: 'listening' };
    return [{ kind: 'close' }];
  };
  const stopSpeaking = (): FloorAction[] => (agentSpeaking ? [{ kind: 'stopSpeaking' }] : []);

  function onTalkedOver(event: Extract<FloorEvent, { kind: 'talkedOver' }>): FloorAction[] {
    if (state.kind !== 'hasFloor' || event.voicedMs < limits.interruptAfterMs) return [];
    // The asker cutting in keeps the exchange; someone else talking to the room ends it.
    return event.speakerId === state.addresser ? stopSpeaking() : [...stopSpeaking(), ...close()];
  }

  function onLine(event: Extract<FloorEvent, { kind: 'line' }>, now: number): FloorAction[] {
    if (event.final && isDismissal(event.text)) {
      if (state.kind !== 'hasFloor') return [];
      return [...stopSpeaking(), ...close()];
    }
    if (state.kind === 'hasFloor' && event.speakerId === state.addresser) {
      state.lastActivity = now;
      return [];
    }
    if (isAddressed(event.text, event.final, address)) {
      if (state.kind === 'hasFloor' && state.addresser === event.speakerId) return [];
      return open(event.speakerId, now);
    }
    return [];
  }

  function onSpeech(event: Extract<FloorEvent, { kind: 'speech' }>, now: number): FloorAction[] {
    if (event.speaking) {
      speaking.add(event.speakerId);
      if (state.kind === 'waitingForGap' && state.quietSince !== null) {
        // The pause was taken: say it quietly instead.
        state = { kind: 'listening' };
        return [{ kind: 'postInChat' }];
      }
    } else {
      speaking.delete(event.speakerId);
      if (speaking.size === 0) {
        lastQuiet = now;
        if (state.kind === 'waitingForGap') state.quietSince = now;
      }
    }
    if (state.kind === 'hasFloor' && event.speakerId === state.addresser) state.lastActivity = now;
    return [];
  }

  function onTick(now: number): FloorAction[] {
    if (state.kind === 'waitingForGap') {
      return state.quietSince !== null && now - state.quietSince >= limits.speakUpGapMs
        ? open(null, now)
        : [];
    }
    if (state.kind !== 'hasFloor') return [];
    const askerTalking = state.addresser !== null && speaking.has(state.addresser);
    if (!agentSpeaking && !askerTalking && now - state.lastActivity >= limits.yieldAfterMs) {
      return close();
    }
    return [];
  }

  return {
    isOpen: (): boolean => state.kind === 'hasFloor',

    isFree: (): boolean => state.kind !== 'hasFloor' && !agentSpeaking,

    mayAnswer: (speakerId: string): boolean =>
      state.kind === 'hasFloor' &&
      !agentSpeaking &&
      (state.addresser === null || state.addresser === speakerId),

    handle: (event: FloorEvent, at: Date): FloorAction[] => {
      const now = at.getTime();
      switch (event.kind) {
        case 'line':
          return onLine(event, now);
        case 'speech':
          return onSpeech(event, now);
        case 'talkedOver':
          return onTalkedOver(event);
        case 'addressedByCheck':
          if (state.kind === 'hasFloor') return [];
          return open(event.speakerId, now);
        case 'agentSpeaking':
          agentSpeaking = event.speaking;
          if (state.kind === 'hasFloor') state.lastActivity = now;
          return [];
        case 'speakUpReady':
          if (state.kind !== 'listening') return [];
          state = { kind: 'waitingForGap', quietSince: speaking.size === 0 ? lastQuiet : null };
          return [];
        case 'tick':
          return onTick(now);
      }
    },
  };
}
