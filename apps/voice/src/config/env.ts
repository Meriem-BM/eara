import { allOrNone, type EnvSource, readEnv, services } from '@eara/config';
import { z } from 'zod';

const VoiceEnv = z
  .object({
    VOICE_PORT: z.coerce.number().int().positive().default(8790),
    DATABASE_URL: z.url(),
    /** The same secret the api signs meeting sessions with. */
    VOICE_SESSION_SECRET: services.VoicePage.shape.VOICE_SESSION_SECRET,
    ...services.Recall.shape,
    ...services.MeetingLimits.shape,
    ...services.QuestionLimits.shape,
    ...services.WebLimits.shape,
    ...services.Tavily.partial().shape,
    ...services.Langfuse.partial().shape,
    ...services.Tracing.shape,
  })
  .superRefine(allOrNone([services.Langfuse]));
export type VoiceEnv = z.infer<typeof VoiceEnv>;

export const readVoiceEnv = (source: EnvSource): VoiceEnv => readEnv(VoiceEnv, source);
