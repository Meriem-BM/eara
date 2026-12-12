import { z } from 'zod';

const SpeechEnv = z.object({
  DEEPGRAM_API_KEY: z.string().min(1),
  VOICE_STT_MODEL: z.string().min(1).default('flux-general-en'),
  VOICE_TTS_VOICE: z.string().min(1).default('flux-hannah-en'),
});
export type SpeechEnv = z.infer<typeof SpeechEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readSpeechEnv(source: Record<string, string | undefined>): SpeechEnv {
  const parsed = SpeechEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
