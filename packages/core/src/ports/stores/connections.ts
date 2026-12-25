import type { IdentityKind, Scope } from '../../domain/conversation/people.ts';
import type { ChannelKind } from '../../domain/conversation/threads.ts';

// The chats, addresses and Slack a company linked.

/** A chat or an address linked to a workspace, in the name of the member who linked it. */
export interface Connection {
  connectionId: string;
  workspaceId: string;
  ownerId: string;
}

/**
 * Webhooks and the worker arrive with no sign-in, so they can't open a scope yet. These
 * lookups come before one, and return ids and nothing else.
 */
export interface ConnectionDirectory {
  /** The active connection, if its owner is still a member. */
  findConnection(channel: ChannelKind, externalRef: string): Promise<Connection | null>;
  /** The member of this workspace with that handle (contacts never match). */
  findMemberByHandle(
    workspaceId: string,
    kind: IdentityKind,
    value: string,
  ): Promise<string | null>;
}

/** A buffered thread ready to process: gone quiet, full, or an email. */
export interface ReadyThread {
  workspaceId: string;
  connectionId: string;
  /** The member who linked the chat or address: ingesting runs in their name. */
  ownerId: string;
  threadExternalId: string;
}

export interface InboundQueue {
  readyThreads(quietBefore: Date, maxBatch: number): Promise<ReadyThread[]>;
}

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
