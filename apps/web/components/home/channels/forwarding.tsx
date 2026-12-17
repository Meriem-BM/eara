'use client';

import { Forward } from 'lucide-react';
import { useActionState } from 'react';
import { newForwardingAddress } from '@web/app/home/channels/actions.ts';
import { IDLE } from '@web/common/constants/form.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CopyButton } from '@web/components/ui/copy.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Code } from '@web/components/ui/status.tsx';

export function Forwarding({ hasAddress }: { hasAddress: boolean }) {
  return (
    <Row
      icon={<Forward className="size-4.25" />}
      title="Email forwarding"
      detail={
        hasAddress
          ? 'Forward or CC threads you want remembered. Lost your address? Make a new one.'
          : 'Forward or CC threads you want remembered, from your own address'
      }
    >
      <Address hasAddress={hasAddress} />
    </Row>
  );
}

/** The address is shown once, when it's made. */
function Address({ hasAddress }: { hasAddress: boolean }) {
  const [state, action, pending] = useActionState(newForwardingAddress, IDLE);
  if (state.done) {
    return (
      <>
        <Code>{state.done}</Code>
        <CopyButton text={state.done} />
      </>
    );
  }
  const label = hasAddress ? 'New address' : 'Get my address';
  return (
    <form action={action} className="flex items-center gap-2">
      {state.error && <span className="text-[13px] text-rose-ink">{state.error}</span>}
      <Button size="small" variant={hasAddress ? 'line' : 'ink'} disabled={pending}>
        {pending ? 'Making…' : label}
      </Button>
    </form>
  );
}
