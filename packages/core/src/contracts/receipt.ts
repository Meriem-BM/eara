import { z } from 'zod';

import { RecordKind } from '../domain/memory/records.ts';

// What a tool showed the agent that an answer may cite: a record or a transcript
// excerpt, with the text the model saw. A citation must quote that text exactly.

export const Receipt = z.object({
  type: z.enum(['record', 'episode']),
  id: z.uuid(),
  text: z.string().min(1),
  /** Set for records: an open question lets the agent say "nobody has decided that yet". */
  recordKind: RecordKind.nullable(),
});
export type Receipt = z.infer<typeof Receipt>;
