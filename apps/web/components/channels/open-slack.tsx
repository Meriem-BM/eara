import { ExternalButton } from '@web/components/ui/button.tsx';

/** Opens the company's Slack, where Eara is under Apps. */
export function OpenSlack({ teamId, size }: { teamId: string; size?: 'small' }) {
  return (
    <ExternalButton href={`https://app.slack.com/client/${teamId}`} size={size}>
      Open Slack
    </ExternalButton>
  );
}
