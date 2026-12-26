import { z } from 'zod';

// Connecting a member's Google Calendar, as the web app sees it.

export const CalendarStatus = z.object({
  google: z
    .object({
      email: z.string(),
      /** `read_only`: Eara can't book on it until it is connected again. */
      status: z.enum(['active', 'read_only', 'revoked']),
    })
    .nullable(),
});
export type CalendarStatus = z.infer<typeof CalendarStatus>;

export const GoogleConnected = z.object({ email: z.string() });
export type GoogleConnected = z.infer<typeof GoogleConnected>;
