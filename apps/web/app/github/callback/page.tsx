import type { Metadata } from 'next';
import { type ReturnPageProps, SignInReturn } from '@web/components/home/sign-in-return.tsx';

export const metadata: Metadata = { title: 'GitHub' };

/** Where GitHub sends the browser back after sign-in. */
export default function GithubCallbackPage({ searchParams }: ReturnPageProps) {
  return (
    <SignInReturn
      searchParams={searchParams}
      service="GitHub"
      title="GitHub not connected"
      connectPath="/github/connect"
      next="/home/integrations"
      refused="GitHub did not finish the sign-in. Try again from the Integrations page."
    />
  );
}
