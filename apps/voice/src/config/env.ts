import { z } from 'zod';

const VoiceEnv = z.object({
  VOICE_PORT: z.coerce.number().int().positive().default(8790),
  DATABASE_URL: z.url(),
  /** The same secret the api signs meeting sessions with. */
  VOICE_SESSION_SECRET: z.string().min(32),
  RECALL_API_KEY: z.string().min(1),
  RECALL_REGION: z.string().regex(/^[a-z]+-[a-z]+-\d$/),
});
export type VoiceEnv = z.infer<typeof VoiceEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readVoiceEnv(source: Record<string, string | undefined>): VoiceEnv {
  const parsed = VoiceEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
