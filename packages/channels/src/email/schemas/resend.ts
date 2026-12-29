import { z } from 'zod';

export const Received = z.looseObject({
  raw: z.looseObject({ download_url: z.url() }).nullable(),
  authentication: z.looseObject({ dmarc: z.string() }).nullable(),
  to: z.array(z.string()),
  cc: z.array(z.string()).optional(),
  bcc: z.array(z.string()).optional(),
  received_for: z.array(z.string()).optional(),
});

export const Sent = z.looseObject({ id: z.string().min(1) });

export const Refusal = z.looseObject({ name: z.string() });

export const EmailReceived = z.looseObject({
  type: z.literal('email.received'),
  data: z.looseObject({ email_id: z.string().min(1) }),
});
