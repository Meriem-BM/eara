import { SignInReturn } from '@web/components/home/channels/sign-in-return.tsx';

/** Where Slack sends the browser back after the owner adds Eara. */
export default function SlackCallbackPage({ searchParams }: PageProps<'/slack/callback'>) {
  return (
    <SignInReturn
      searchParams={searchParams}
      service="Slack"
      title="Slack not added"
      connectPath="/slack/connect"
      next="/slack/added"
      refused="Slack did not give access. Try again from the Channels page."
      taken="This Slack is already connected to another company."
    />
  );
}
