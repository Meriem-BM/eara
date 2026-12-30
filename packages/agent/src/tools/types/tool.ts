import type {
  AgentOperations,
  AgentSurface,
  CalendarBooking,
  CalendarReader,
  ChatRef,
  ConversationChannel,
  GithubReader,
  GithubWriter,
  MeetingJoiner,
  Person,
  PrivacyControls,
  Scope,
  TeammateMessages,
  TeamStore,
  WebSearch,
} from '@eara/core';
import type { MemoryEditor, MemoryReader } from '@eara/memory';
import type {
  ActionTool as RuntimeActionTool,
  ReadTool as RuntimeReadTool,
  TerminalTool as RuntimeTerminalTool,
  ToolOutcome as RuntimeToolOutcome,
} from '@eara/runtime';
import type { FollowUpModels } from '../../follow-up/types/follow-up.ts';
import type { Wording } from '../../wording/wording.ts';
import type { Service } from '../constants/services.ts';
import type { CitableItem } from './citable.ts';

/** Lets a tool change memory for the asker. */
export interface MemoryChanges {
  editor: MemoryEditor;
  /** What the asker wrote in this request. Corrections must come from these words. */
  words: readonly string[];
  /** Where they wrote it. */
  channel: ConversationChannel;
}

/** Lets a tool manage the company's data and members. */
export interface DataAccess {
  privacy: PrivacyControls;
  team: Pick<TeamStore, 'memberAddresses'>;
  /** False when no email can be sent, because exports go by email. */
  canEmail: boolean;
}

/** Lets a tool look things up on the web. */
interface WebAccess {
  service: WebSearch;
  /** Throws when the company has used the web enough today. */
  mayLookUp(scope: Scope): Promise<void>;
  /** What the asker wrote in this request. */
  words: readonly string[];
  /** Everything this run has read so far. */
  found(): readonly CitableItem[];
}

/** Lets a tool send Eara to a meeting. */
interface MeetingAccess {
  service: MeetingJoiner;
  /** What the asker wrote in this request. The link must come from here. */
  words: readonly string[];
}

/** Lets a run end with the follow-up to a call. */
interface FollowUpAccess {
  models: FollowUpModels;
  /** What the asker wrote in this request. Changes to a draft must come from here. */
  words: readonly string[];
}

/** The live meeting it was asked in, and what was noted there. */
interface MeetingRoom {
  /** The start of every conversation's ref since the last person joined. */
  ref: string;
  title: string;
  operations: Pick<AgentOperations, 'appliedIn'>;
}

/** What every tool gets. It never gives more access than the asker has. */
export interface ToolContext {
  scope: Scope;
  asker: Person;
  reader: MemoryReader;
  now: Date;
  /** Set when the question is about a past date. */
  asOf?: Date;
  /** Finds an item this run returned, by the ref the model saw. */
  resolve(ref: string): CitableItem | undefined;
  /** Null when calendars aren't set up. */
  calendar: CalendarReader | null;
  /** Null when calendars aren't set up. */
  booking: CalendarBooking | null;
  /** Null when meetings aren't set up. */
  meetings: MeetingAccess | null;
  /** Writes to teammates. Null outside a meeting. */
  teammates: TeammateMessages | null;
  /** Null where follow-ups aren't offered. */
  followUps: FollowUpAccess | null;
  /** Null outside a meeting. */
  room: MeetingRoom | null;
  /** Null where memory can't be changed. */
  changes: MemoryChanges | null;
  /** Null where the company's data can't be managed. */
  data: DataAccess | null;
  /** Null when web search isn't set up. */
  web: WebAccess | null;
  /** Null when GitHub isn't set up. */
  github: GithubReader | null;
  /** Null where GitHub can't be changed. */
  githubChanges: GithubWriter | null;
  /** The asker's private chat, for news that comes later. Null in a group. */
  askedIn: ChatRef | null;
  /** What to say in fixed words, in the company's language. */
  wording: Wording;
  /** Stops the call when the run is out of time. */
  signal: AbortSignal;
}

/** What a tool found. The model can cite `receipts`, and can read `data` but not cite it. */
export interface ToolOutput {
  receipts: readonly CitableItem[];
  data?: Readonly<Record<string, unknown>>;
  /** What people said that is in `data`. It is checked like a receipt. */
  alsoRead?: readonly string[];
}

export type ToolOutcome = RuntimeToolOutcome<ToolOutput>;

/** Where a tool can be used. */
export interface Offered {
  readonly surfaces: readonly AgentSurface[];
  /** Only when nobody else can read the conversation. */
  readonly privateOnly?: true;
  /** Only where memory can be changed. */
  readonly changesMemory?: 'corrects' | 'forgets' | 'merges';
  /** Only when this is set up. */
  readonly needs?: Service;
}

export interface ReadTool extends RuntimeReadTool<ToolContext, ToolOutput>, Offered {}

export interface ActionTool extends RuntimeActionTool<ToolContext, ToolOutput>, Offered {}

export interface TerminalTool extends RuntimeTerminalTool, Offered {}

export type Tool = ReadTool | ActionTool | TerminalTool;
