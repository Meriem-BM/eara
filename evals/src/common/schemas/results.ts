import { z } from 'zod';

export const MetricRow = z.object({
  name: z.string(),
  value: z.number().nullable(),
  target: z.string(),
  passed: z.boolean().nullable(),
});
