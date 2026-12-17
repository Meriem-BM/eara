import { Mail } from 'lucide-react';
import { CopyButton } from '@web/components/ui/copy.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Code, Hint } from '@web/components/ui/status.tsx';

interface EmailProps {
  assistantName: string;
  address: string | null;
}

export function Email({ assistantName, address }: EmailProps) {
  return (
    <Row
      icon={<Mail className="size-4.25" />}
      title="Email"
      detail={`Write to ${assistantName}, or copy it on a thread`}
    >
      {address === null ? (
        <Hint>No address yet</Hint>
      ) : (
        <>
          <Code>{address}</Code>
          <CopyButton text={address} />
        </>
      )}
    </Row>
  );
}
