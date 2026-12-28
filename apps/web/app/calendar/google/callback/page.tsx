import type { Metadata } from 'next';
import { type ReturnPageProps, SignInReturn } from '@web/components/home/sign-in-return.tsx';

export const metadata: Metadata = { title: 'Google Calendar' };

/** Where Google sends the browser back after sign-in. */
export default function GoogleCallbackPage({ searchParams }: ReturnPageProps) {
  return (
    <SignInReturn
      searchParams={searchParams}
      service="Google"
      title="Calendar not connected"
      connectPath="/calendar/google/connect"
      next="/home/integrations"
      refused="Calendar access was not given. Tick the calendar box on Google’s screen and try again."
    />
  );
}
