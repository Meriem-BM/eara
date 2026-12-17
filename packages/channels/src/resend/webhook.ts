import { z } from 'zod';

// Resend's webhooks carry metadata only: for a received email, its id. The message
// itself is fetched with that id (client.ts).

const EmailReceived = z.looseObject({
  type: z.literal('email.received'),
  data: z.looseObject({ email_id: z.string().min(1) }),
});

/** The id of the email an email.received event announces; null for any other event. */
export function receivedEmailId(json: unknown): string | null {
  const event = EmailReceived.safeParse(json);
  return event.success ? event.data.data.email_id : null;
}
