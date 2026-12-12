import { type AddressOptions, isAddressed, isDismissal } from './addressing.ts';

// Who has the floor. Speech models are built for one-on-one and can't tell from
// mixed audio who is talking, so this decides from the platform's speaker events
// and the page's own voice detection when Eara may talk. Pure: the session feeds
// events and carries out the actions.

export interface FloorLimits {
  /** The person who asked has been quiet this long: the exchange is over. */
  yieldAfterMs: number;
  /** Someone has spoken over Eara for this much voiced time: a real interruption, not "mm". */
  interruptAfterMs: number;
  /** Silence needed before speaking up unasked. */
  speakUpGapMs: number;
}

export type FloorEvent =
  | { kind: 'line'; speakerId: string; text: string; final: boolean }
  /** From the platform: who started or stopped talking. Its "stopped" comes late. */
  | { kind: 'speech'; speakerId: string; speaking: boolean }
  /** From the page: how much voiced audio someone has spoken since they started. */
  | { kind: 'talkedOver'; speakerId: string; voicedMs: number }
  /** The address check found that a line the name matcher missed was for Eara. */
  | { kind: 'addressedByCheck'; speakerId: string }
  | { kind: 'agentSpeaking'; speaking: boolean }
  | { kind: 'speakUpReady' }
  | { kind: 'tick' };

export type FloorAction =
  | { kind: 'open'; addresser: string | null }
  | { kind: 'close' }
  | { kind: 'stopSpeaking' }
  | { kind: 'postInChat' };

type State =
  | { kind: 'listening' }
  | { kind: 'hasFloor'; addresser: string | null; lastActivity: number }
  | { kind: 'waitingForGap'; quietSince: number | null };

export function createFloor(limits: FloorLimits, address: AddressOptions = {}) {
  let state: State = { kind: 'listening' };
  let agentSpeaking = false;
  /** Who is talking now. */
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

  /** Someone has spoken over Eara long enough to count; Eara stops or steps back. */
  function onTalkedOver(event: Extract<FloorEvent, { kind: 'talkedOver' }>): FloorAction[] {
    if (state.kind !== 'hasFloor' || event.voicedMs < limits.interruptAfterMs) return [];
    const stop: FloorAction[] = agentSpeaking ? [{ kind: 'stopSpeaking' }] : [];
    // The asker cutting in: stop and listen to them, keep the exchange.
    if (event.speakerId === state.addresser) return stop;
    // Someone else talking to the room: Eara steps back.
    return [...stop, ...close()];
  }

  function onLine(event: Extract<FloorEvent, { kind: 'line' }>, now: number): FloorAction[] {
    if (event.final && isDismissal(event.text)) {
      if (state.kind !== 'hasFloor') return [];
      const stop: FloorAction[] = agentSpeaking ? [{ kind: 'stopSpeaking' }] : [];
      return [...stop, ...close()];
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
