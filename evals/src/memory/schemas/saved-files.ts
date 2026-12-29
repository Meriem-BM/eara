import { z } from 'zod';

export const EvidenceFile = z.object({ labels: z.record(z.string(), z.array(z.string())) });

export const ChecksFile = z.array(
  z.object({
    recordId: z.string(),
    true: z.boolean(),
    rightPerson: z.boolean(),
    reason: z.string(),
  }),
);
