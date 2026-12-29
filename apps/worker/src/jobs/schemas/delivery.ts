import { Scope } from '@eara/core';
import { z } from 'zod';

export const State = z.record(z.string(), z.unknown());

export const Delivered = z.object({
  // No run when a limit was reached, and no ref when the channel didn't say.
  delivered: z.object({
    scope: Scope,
    runId: z.uuid().nullable(),
    ref: z.string().min(1).nullable(),
  }),
});

export type Sent = z.infer<typeof Delivered>['delivered'];
