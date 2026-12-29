import type { LiveCase, Step } from '../schemas/live.ts';

export interface StepResult {
  step: Step;
  /** From the last word of the question to Eara's first sound. */
  firstSoundMs: number | null;
  /** From the first sound over Eara to its silence. */
  stoppedMs: number | null;
  heard: string;
  problems: string[];
}

export interface MeetingOptions {
  one: LiveCase;
  origin: string;
  session: string;
  voices: Voices;
  fullNameOf(name: string): string;
}

export interface EaraPage {
  hear(frame: Float32Array): void;
  /** When Eara began to be heard after this moment, or null. */
  startedAfter(at: number): number | null;
  /** When what Eara said last ends, or null when it said nothing. */
  lastHeardAt(): number | null;
  isHeard(): boolean;
  heardBetween(from: number, to: number): Float32Array;
}

/** The computer voices that hold the meeting, and the ear that writes down what Eara says. */
export interface Voices {
  speak(person: string, text: string): Promise<Float32Array>;
  writeDown(samples: Float32Array): Promise<string>;
}
