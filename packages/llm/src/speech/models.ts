import type { LiveTranscriber, Speaker } from '@eara/core';
import type { SpeechEnv } from '../setup/config.ts';
import { createSpeaker } from './speaker.ts';
import { createTranscriber } from './transcriber.ts';

export interface SpeechModels {
  transcriber: LiveTranscriber;
  speaker: Speaker;
}

/** Speech for live meetings, both ways, from Deepgram. */
export function createSpeechModels(env: SpeechEnv): SpeechModels {
  return {
    transcriber: createTranscriber({ apiKey: env.DEEPGRAM_API_KEY, model: env.VOICE_STT_MODEL }),
    speaker: createSpeaker({ apiKey: env.DEEPGRAM_API_KEY, voice: env.VOICE_TTS_VOICE }),
  };
}
