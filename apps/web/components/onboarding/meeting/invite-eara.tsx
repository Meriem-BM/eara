import { CopyField } from '@web/components/ui/copy.tsx';
import { PasteLink } from './paste-link.tsx';

interface InviteEaraProps {
  workspaceId: string;
  /** Null when this server has no email: a link is then the only way in. */
  address: string | null;
}

export function InviteEara({ workspaceId, address }: InviteEaraProps) {
  return (
    <>
      {address !== null && <CopyField text={address} />}
      <PasteLink workspaceId={workspaceId} open={address === null} />
    </>
  );
}
