import { SignInReturn } from '@web/components/home/sign-in-return.tsx';

/** Where GitHub sends the browser back after sign-in. */
export default function GithubCallbackPage({ searchParams }: PageProps<'/github/callback'>) {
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
