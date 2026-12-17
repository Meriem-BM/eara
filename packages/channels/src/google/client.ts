import type { GoogleClient, GoogleClientOptions } from '../common/types/google.ts';
import { eventsBetween } from './events.ts';
import { googleSignIn } from './sign-in.ts';

/** Google sign-in and the Calendar API, read-only. */
export const createGoogleClient = (options: GoogleClientOptions): GoogleClient => ({
  ...googleSignIn(options),
  events: (accessToken, from, to) => eventsBetween(options, accessToken, from, to),
});
