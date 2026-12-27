import { Mail } from 'lucide-react';
import { CopyButton } from '@web/components/ui/copy.tsx';
import { NotSetUp } from '@web/components/ui/not-set-up.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Code } from '@web/components/ui/status.tsx';

interface EmailProps {
  assistantName: string;
  /** Eara's one address. Null when this server has no email. */
  address: string | null;
}

/** One address: write to it, copy it on a thread to have it remembered, invite it to meetings. */
export function Email({ assistantName, address }: EmailProps) {
  return (
    <Row
      id="email"
      icon={<Mail className="size-4.25" />}
      title="Email"
      detail={`Write to ${assistantName}, or copy it on a thread: it remembers, and replies when asked`}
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
