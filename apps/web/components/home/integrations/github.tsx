import type { GithubStatus } from '@eara/core';
import { connectGithub, disconnectGithub } from '@web/app/home/integrations/actions.ts';
import { ExternalButton } from '@web/components/ui/button.tsx';
import { OwnAccount } from './own-account.tsx';

interface GithubProps {
  workspaceId: string;
  assistantName: string;
  /** Null when this server has no GitHub set up. */
  status: GithubStatus | null;
  missing: readonly string[];
}

export function Github({ workspaceId, assistantName, status, missing }: GithubProps) {
  const github = status?.github ?? null;
  return (
    <OwnAccount
      id="github"
      logo="github"
      title="GitHub"
      detail={detailOf(github, assistantName)}
      workspaceId={workspaceId}
      isSetUp={status !== null}
      missing={missing}
      status={github?.status ?? null}
      connect={connectGithub}
      disconnect={disconnectGithub}
    >
      <ExternalButton size="small" variant="line" href={status?.repositoriesUrl}>
        Choose repositories
      </ExternalButton>
    </OwnAccount>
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
