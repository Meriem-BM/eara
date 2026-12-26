// @eara/integrations: the tools Eara uses for people, one folder per provider and plugin
// (google/calendar, github, tavily). Where people talk to Eara is @eara/channels.

export { withAccess as withGithubAccess } from './github/access.ts';
export { createGithubReader } from './github/reader.ts';
export { createGithubSignIn, type GithubSignIn } from './github/sign-in.ts';
export { createGithubWriter } from './github/writer.ts';
export { createCalendarBooking } from './google/calendar/booking.ts';
export { createGoogleClient } from './google/calendar/client.ts';
export { createCalendarReader } from './google/calendar/reader.ts';
export type { GoogleClient, NewEvent } from './google/calendar/types.ts';
export { createTavilySearch } from './tavily/client.ts';
