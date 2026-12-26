import { type AddressOptions, isAddressed, isDismissal } from './hearing/wake-word.ts';

// When Eara may talk. Speech models are built for one-on-one and can't tell from mixed
// audio who is talking, so this decides from the platform's speaker events and the page's
// own voice detection. Pure: the meeting feeds events and carries out the actions.

export interface FloorLimits {
  yieldAfterMs: number;
  interruptAfterMs: number;
}

export type FloorEvent =
  | { kind: 'line'; speakerId: string; text: string; final: boolean }
  /** From the platform: who started or stopped talking. Its "stopped" comes late. */
  | { kind: 'speech'; speakerId: string; speaking: boolean }
  | { kind: 'talkedOver'; speakerId: string; voicedMs: number }
  | { kind: 'addressedByCheck'; speakerId: string }
  | { kind: 'agentSpeaking'; speaking: boolean }
  | { kind: 'tick' };

export type FloorAction =
  | { kind: 'open'; addresser: string }
  | { kind: 'close' }
  | { kind: 'stopSpeaking' };

type State = { kind: 'listening' } | { kind: 'hasFloor'; addresser: string; lastActivity: number };

export function createFloor(limits: FloorLimits, address: AddressOptions = {}) {
  let state: State = { kind: 'listening' };
  let agentSpeaking = false;
  const speaking = new Set<string>();

  const open = (addresser: string, now: number): FloorAction[] => {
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
    // The asker cutting in keeps the exchange. Someone else talking to the room ends it.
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
    isOpen: (): boolean => state.kind === 'hasFloor',

    isFree: (): boolean => state.kind !== 'hasFloor' && !agentSpeaking,

    mayAnswer: (speakerId: string): boolean =>
      state.kind === 'hasFloor' && !agentSpeaking && state.addresser === speakerId,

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
        case 'tick':
          return onTick(now);
      }
    },
  };
}
