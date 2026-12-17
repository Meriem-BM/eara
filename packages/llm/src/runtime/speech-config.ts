import { type EnvSource, readEnv } from '@eara/config';
import { z } from 'zod';

const SpeechEnv = z.object({
  DEEPGRAM_API_KEY: z.string().min(1),
  VOICE_STT_MODEL: z.string().min(1).default('flux-general-en'),
  VOICE_TTS_VOICE: z.string().min(1).default('flux-hannah-en'),
});
export type SpeechEnv = z.infer<typeof SpeechEnv>;

export const readSpeechEnv = (source: EnvSource): SpeechEnv => readEnv(SpeechEnv, source);
