export interface FloorLimits {
  yieldAfterMs: number;
  interruptAfterMs: number;
  speakUpGapMs: number;
}

export type FloorEvent =
  | { kind: 'line'; speakerId: string; text: string; final: boolean }
  /** From the platform: who started or stopped talking. Its "stopped" comes late. */
  | { kind: 'speech'; speakerId: string; speaking: boolean }
  | { kind: 'talkedOver'; speakerId: string; voicedMs: number }
  | { kind: 'addressedByCheck'; speakerId: string }
  | { kind: 'agentSpeaking'; speaking: boolean }
  | { kind: 'speakUpReady' }
  | { kind: 'tick' };

export type FloorAction =
  | { kind: 'open'; addresser: string | null }
  | { kind: 'close' }
  | { kind: 'stopSpeaking' }
  | { kind: 'postInChat' };
