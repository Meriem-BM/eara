import type { Scope } from '../../domain/conversation/people.ts';

// The company's Slack.

/** What Slack hands back when the owner adds Eara to their Slack. */
export interface SlackInstall {
  teamId: string;
  teamName: string;
  /** Eara's own user in that Slack: its messages are never taken as anyone's. */
  botUserId: string;
  botToken: string;
}

/** The company's Slack, in a scope: every member sees it, only the owner adds or removes it. */
export interface SlackInstallStore {
  get(scope: Scope): Promise<Pick<SlackInstall, 'teamId' | 'teamName' | 'botToken'> | null>;
  /**
   * Adds it, or replaces the one there. Throws `forbidden` unless the asker owns the
   * company, and `conflict` when this Slack belongs to another company.
   */
  save(scope: Scope, install: SlackInstall): Promise<void>;
  /** Owner only. For anyone else it does nothing. */
  remove(scope: Scope): Promise<void>;
}

/** Slack's events name only the Slack: the company it belongs to, before there is a scope. */
export interface SlackDirectory {
  find(teamId: string): Promise<{
    workspaceId: string;
    /** Who added it: channel messages are kept in their name. */
    installerId: string;
    botUserId: string;
    botToken: string;
  } | null>;
}
