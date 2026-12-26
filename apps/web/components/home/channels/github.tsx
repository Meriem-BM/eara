import type { GithubStatus } from '@eara/core';
import { connectGithub, disconnectGithub } from '@web/app/home/channels/actions.ts';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Button, ExternalButton } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected } from '@web/components/ui/status.tsx';
import { detailFor, NotSetUp } from './not-set-up.tsx';

interface GithubProps {
  workspaceId: string;
  assistantName: string;
  /** Null when this server has no GitHub set up. */
  status: GithubStatus | null;
  missing: readonly string[];
}

/** Each member's own: nobody else in the company sees it. */
export function Github({ workspaceId, assistantName, status, missing }: GithubProps) {
  const github = status?.github ?? null;
  return (
    <Row
      id="github"
      icon={<ServiceLogo name="github" />}
      title="GitHub"
      detail={detailFor(missing, detailOf(github, assistantName))}
    >
      {status === null ? (
        <NotSetUp />
      ) : (
        <>
          {github?.status === 'active' ? (
            <>
              <Connected />
              <ExternalButton size="small" variant="line" href={status.repositoriesUrl}>
                Choose repositories
              </ExternalButton>
            </>
          ) : (
            <form action={connectGithub}>
              <CompanyField id={workspaceId} />
              <Button size="small">{github === null ? 'Connect' : 'Reconnect'}</Button>
            </form>
          )}
          {github !== null && (
            <form action={disconnectGithub}>
              <CompanyField id={workspaceId} />
              <Button size="small" variant="line">
                Disconnect
              </Button>
            </form>
          )}
        </>
      )}
    </Row>
  );
}

function detailOf(github: GithubStatus['github'], assistantName: string): string {
  switch (github?.status) {
    case undefined:
      return `Only for you: ${assistantName} reads your issues, pull requests and code, and changes an issue once you say yes`;
    case 'active':
      return `${github?.account}. ${assistantName} sees only the repositories you choose.`;
    case 'revoked':
      return `${assistantName} can no longer read ${github?.account}. Connect it again.`;
  }
}
