import { z } from 'zod';

// Read once, on the server. The Clerk keys are read by Clerk itself.
export const env = z
  .object({
    EARA_API_URL: z.url(),
    /** The Clerk JWT template the API's tokens come from (`pnpm auth:setup` makes it). */
    CLERK_JWT_TEMPLATE: z.string().min(1).default('eara'),
    /** This app's own address, for the invite links it shows. */
    NEXT_PUBLIC_APP_URL: z.url(),
  })
  .parse({
    EARA_API_URL: process.env.EARA_API_URL,
    CLERK_JWT_TEMPLATE: process.env.CLERK_JWT_TEMPLATE,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  });
