import type { ReactNode } from 'react';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { detailFor, NotSetUp } from '@web/components/ui/not-set-up.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected } from '@web/components/ui/status.tsx';

type Action = (form: FormData) => Promise<void>;

interface OwnAccountProps {
  id: string;
  logo: string;
  title: string;
  detail: string;
  workspaceId: string;
  /** False when this server has no settings for it. */
  isSetUp: boolean;
  missing: readonly string[];
  /** Null until the member connects theirs. */
  status: string | null;
  connect: Action;
  disconnect: Action;
  /** Shown once it's connected. */
  children?: ReactNode;
}

/** An account each member connects for themselves: nobody else in the company sees it. */
export function OwnAccount(props: OwnAccountProps) {
  const { id, logo, title, detail, workspaceId, isSetUp, missing, status } = props;
  const isConnected = status === 'active';
  return (
    <Row
      id={id}
      icon={<ServiceLogo name={logo} />}
      title={title}
      detail={detailFor(missing, detail)}
    >
      {!isSetUp && <NotSetUp />}
      {isSetUp && isConnected && <Connected />}
      {isSetUp && isConnected && props.children}
      {isSetUp && !isConnected && (
        <form action={props.connect}>
          <CompanyField id={workspaceId} />
          <Button size="small">{status === null ? 'Connect' : 'Reconnect'}</Button>
        </form>
      )}
      {isSetUp && status !== null && (
        <form action={props.disconnect}>
          <CompanyField id={workspaceId} />
          <Button size="small" variant="line">
            Disconnect
          </Button>
        </form>
      )}
    </Row>
  );
}
