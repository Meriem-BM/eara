export interface FloorLimits {
  yieldAfterMs: number;
  interruptAfterMs: number;
}

export type FloorEvent =
  | { kind: 'line'; speakerId: string; text: string; final: boolean }
  /** From the platform: who started or stopped talking. Its "stopped" comes late. */
  | { kind: 'speech'; speakerId: string; speaking: boolean }
  /** From the page: this much sound over Eara. It may be a voice, or a noise. */
  | { kind: 'talkedOver'; voicedMs: number }
  | { kind: 'addressedByCheck'; speakerId: string }
  | { kind: 'agentSpeaking'; speaking: boolean }
  | { kind: 'tick' };

export type FloorAction =
  { kind: 'open'; addresser: string } | { kind: 'close' } | { kind: 'stopSpeaking' };
