import { Mail } from 'lucide-react';
import { detailFor, NotSetUp } from '@web/components/channels/not-set-up.tsx';
import { CopyButton } from '@web/components/ui/copy.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Code } from '@web/components/ui/status.tsx';

interface EmailProps {
  assistantName: string;
  /** Eara's one address. Null when this server has no email. */
  address: string | null;
  missing: readonly string[];
}

/** One address: write to it, copy it on a thread to have it remembered, invite it to meetings. */
export function Email({ assistantName, address, missing }: EmailProps) {
  return (
    <Row
      id="email"
      icon={<Mail className="size-4.25" />}
      title="Email"
      detail={detailFor(
        missing,
        `Write to ${assistantName}, or copy it on a thread: it remembers, and replies when asked`,
      )}
    >
      {address === null ? (
        <NotSetUp />
      ) : (
        <>
          <Code>{address}</Code>
          <CopyButton text={address} />
        </>
      )}
    </Row>
  );
}
