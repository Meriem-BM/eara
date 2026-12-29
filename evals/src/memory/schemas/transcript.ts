import { z } from 'zod';

export const TranscriptAnswer = z.object({ found: z.boolean(), answer: z.string() });
