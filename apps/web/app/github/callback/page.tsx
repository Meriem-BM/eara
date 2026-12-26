import { SignInReturn } from '@web/components/home/channels/sign-in-return.tsx';

/** Where GitHub sends the browser back after sign-in. */
export default function GithubCallbackPage({ searchParams }: PageProps<'/github/callback'>) {
  return (
    <SignInReturn
      searchParams={searchParams}
      service="GitHub"
      title="GitHub not connected"
      connectPath="/github/connect"
      next="/home/channels"
      refused="GitHub did not finish the sign-in. Try again from the Channels page."
    />
  );
}
