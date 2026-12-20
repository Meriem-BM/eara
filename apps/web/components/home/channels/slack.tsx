import { Unplug } from 'lucide-react';
import { addSlack, removeSlack } from '@web/app/home/channels/actions.ts';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { MenuItem, MoreMenu } from '@web/components/ui/more-menu.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected, Hint } from '@web/components/ui/status.tsx';
import { detailFor, NotSetUp } from './not-set-up.tsx';

interface SlackProps {
  assistantName: string;
  /** Null when this server has no Slack app; a team name once the owner added it. */
  slack: { teamName: string | null } | null;
  /** Only the owner adds or removes it. */
  isOwner: boolean;
  missing: readonly string[];
}

export function Slack({ assistantName, slack, isOwner, missing }: SlackProps) {
  const added = slack?.teamName ?? null;
  const detail =
    added === null
      ? `Message ${assistantName}, or mention it in a channel it's invited to`
      : `In ${added}: message ${assistantName}, or mention it in a channel it's invited to`;
  return (
    <Row
      id="slack"
      icon={<ServiceLogo name="slack" />}
      title="Slack"
      detail={detailFor(missing, detail)}
    >
      {slack === null ? (
        <NotSetUp />
      ) : added !== null ? (
        <>
          <Connected />
          {isOwner && (
            <MoreMenu label="Slack options">
              <form action={removeSlack}>
                <MenuItem type="submit" danger icon={<Unplug className="size-4" aria-hidden />}>
                  Remove from Slack
                </MenuItem>
              </form>
            </MoreMenu>
          )}
        </>
      ) : isOwner ? (
        <form action={addSlack}>
          <Button size="small">Add to Slack</Button>
        </form>
      ) : (
        <Hint>The owner adds it</Hint>
      )}
    </Row>
  );
}
