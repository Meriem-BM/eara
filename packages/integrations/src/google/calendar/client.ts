import { eventById, eventsBetween, insertEvent } from './events.ts';
import { googleSignIn } from './sign-in.ts';
import type { GoogleClient, GoogleClientOptions } from './types/calendar.ts';

/** Google sign-in and the Calendar API: a day's events, and events added under a key. */
export const createGoogleClient = (options: GoogleClientOptions): GoogleClient => ({
  ...googleSignIn(options),
  events: (accessToken, from, to) => eventsBetween(options, accessToken, from, to),
  insertEvent: (accessToken, event) => insertEvent(options, accessToken, event),
  eventById: (accessToken, id) => eventById(options, accessToken, id),
});
