import { clerkMiddleware } from '@clerk/nextjs/server';

// Every page needs a signed-in person except signing in and up, and the invite page
// (it sends a visitor to sign up first, then back).
const PUBLIC = /^\/(sign-in|sign-up)(\/|$)|^\/join\//;

export default clerkMiddleware(
  async (auth, request) => {
    if (!PUBLIC.test(request.nextUrl.pathname)) await auth.protect();
  },
  { signInUrl: '/sign-in', signUpUrl: '/sign-up' },
);

export const config = {
  matcher: ['/((?!_next|[^?]*\\.(?:css|js|svg|png|ico|woff2?)$).*)'],
};
