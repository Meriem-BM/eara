import { z } from 'zod';

// Connecting an account elsewhere (Google, GitHub): the browser goes there and comes back.

/** Where to send the browser. */
export const SignInStart = z.object({ url: z.url() });
export type SignInStart = z.infer<typeof SignInStart>;

/** What came back to the web app's callback page. */
export const SignInReturn = z
  .object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(2000) })
  .strict();
export type SignInReturn = z.infer<typeof SignInReturn>;
