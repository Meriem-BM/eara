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

/** Where to send the browser to sign in with Google. */
export const GoogleStart = z.object({ url: z.url() });
export type GoogleStart = z.infer<typeof GoogleStart>;

/** What Google sent back to the web app's callback page. */
export const GoogleConnect = z
  .object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(2000) })
  .strict();
export type GoogleConnect = z.infer<typeof GoogleConnect>;

export const GoogleConnected = z.object({ email: z.string() });
export type GoogleConnected = z.infer<typeof GoogleConnected>;
