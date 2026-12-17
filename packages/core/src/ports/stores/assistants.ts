import type { Assistant, AssistantUpdate, InterviewState } from '../../domain/assistant/profile.ts';
import type { Scope } from '../../domain/conversation/people.ts';

/** The workspace's assistant, read and changed in a scope: every member reads, only the owner writes. */
export interface AssistantStore {
  /** The assistant, or the default one when the workspace never changed it. */
  get(scope: Scope): Promise<Assistant>;
  /** Changes the given fields. Throws `forbidden` unless the asker owns the workspace. */
  update(scope: Scope, patch: AssistantUpdate): Promise<void>;
  /** Saves where the onboarding interview is. Owner only, like `update`. */
  setInterview(scope: Scope, state: InterviewState): Promise<void>;
  /** Only buffer the winning answer. Roll back progress if buffering fails. */
  advanceInterview(
    scope: Scope,
    expected: InterviewState,
    next: InterviewState,
    buffer: () => Promise<void>,
  ): Promise<void>;
}

/** A workspace whose assistant briefs someone each day. */
export interface BriefingCandidate {
  workspaceId: string;
  founderId: string;
  timezone: string;
  briefingHour: number;
  /** The local date of the last briefing sent (YYYY-MM-DD), or null. */
  lastBriefingOn: string | null;
  /** Where to send it: the founder's linked Telegram chat, or null. */
  telegramChatId: string | null;
}

/** Lookups that run before there is a scope (a webhook, the worker); they reveal ids only. */
export interface AssistantDirectory {
  /** The workspace whose assistant owns this address, or null. Case is ignored. */
  workspaceForAddress(address: string): Promise<string | null>;
  briefingCandidates(): Promise<BriefingCandidate[]>;
  /** Records that the workspace's briefing for that local date was sent. */
  markBriefed(workspaceId: string, localDate: string): Promise<void>;
}
