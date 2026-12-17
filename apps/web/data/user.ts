import { currentUser } from '@clerk/nextjs/server';

/** The name they signed up with, or '' when they gave none. */
export async function signedInName(): Promise<string> {
  const user = await currentUser();
  return [user?.firstName, user?.lastName].filter(Boolean).join(' ');
}
