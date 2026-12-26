import { SignInReturn } from '@web/components/home/channels/sign-in-return.tsx';

/** Where Google sends the browser back after sign-in. */
export default function GoogleCallbackPage({
  searchParams,
}: PageProps<'/calendar/google/callback'>) {
  return (
    <SignInReturn
      searchParams={searchParams}
      service="Google"
      title="Calendar not connected"
      connectPath="/calendar/google/connect"
      next="/home/channels"
      refused="Calendar access was not given. Tick the calendar box on Google’s screen and try again."
    />
  );
}
