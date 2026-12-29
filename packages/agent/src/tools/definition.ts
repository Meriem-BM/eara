import {
  type AgentSurface,
  type CalendarBooking,
  type CalendarReader,
  type ChatRef,
  type ConversationChannel,
  EaraError,
  type GithubReader,
  type GithubWriter,
  isEaraError,
  type MeetingJoiner,
  type Person,
  type PrivacyControls,
  type Scope,
  type TeamStore,
  type WebSearch,
} from '@eara/core';
import type { MemoryEditor, MemoryReader } from '@eara/memory';
import {
  type ActionDefinition,
  createToolKit,
  type ReadDefinition,
  type ActionTool as RuntimeActionTool,
  type ReadTool as RuntimeReadTool,
  type TerminalTool as RuntimeTerminalTool,
  type ToolOutcome as RuntimeToolOutcome,
  type ToolBase,
} from '@eara/runtime';
import type { z } from 'zod';
import type { Wording } from '../wording/wording.ts';
import type { CitableItem } from './citable.ts';

// What Eara's tools can use and return. The runtime provides the general tool kit.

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
export interface WebAccess {
  service: WebSearch;
  /** Throws when the company has used the web enough today. */
  mayLookUp(scope: Scope): Promise<void>;
  /** What the asker wrote in this request. */
  words: readonly string[];
  /** Everything this run has read so far. */
  found(): readonly CitableItem[];
}

/** Lets a tool send Eara to a meeting. */
export interface MeetingAccess {
  service: MeetingJoiner;
  /** What the asker wrote in this request. The link must come from here. */
  words: readonly string[];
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

/** What a server may not have set up. A tool that needs one is only offered where it is. */
export const SERVICES = ['data', 'meetings', 'web', 'github', 'githubChanges'] as const;
export type Service = (typeof SERVICES)[number];

/** The service a tool needs. */
export function serviceOf<S extends Service>(
  ctx: ToolContext,
  name: S,
): NonNullable<ToolContext[S]> {
  const service = ctx[name];
  if (!service) throw new EaraError('forbidden', "That can't be done from here.");
  return service;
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
interface Offered {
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

/** An error whose message is written for the asker, in their language. */
export class AskerError extends EaraError {}

const kit = createToolKit<ToolContext, ToolOutput>({
  // The model can recover from these errors.
  expected: (error) => {
    if (!isEaraError(error)) return null;
    const { code, message } = error;
    return error instanceof AskerError ? { code, message, forPerson: true } : { code, message };
  },
});

const offered = ({ surfaces, privateOnly, changesMemory, needs }: Offered): Offered => ({
  surfaces,
  ...(privateOnly === undefined ? {} : { privateOnly }),
  ...(changesMemory === undefined ? {} : { changesMemory }),
  ...(needs === undefined ? {} : { needs }),
});

export const defineReadTool = <Input extends z.ZodObject>(
  definition: ReadDefinition<ToolContext, ToolOutput, Input> & Offered,
): ReadTool => ({ ...kit.defineReadTool(definition), ...offered(definition) });

export const defineActionTool = <Input extends z.ZodObject, Change extends z.ZodObject>(
  definition: ActionDefinition<ToolContext, ToolOutput, Input, Change> & Offered,
): ActionTool => ({ ...kit.defineActionTool(definition), ...offered(definition) });

export const defineTerminalTool = (definition: ToolBase & Offered): TerminalTool => ({
  ...kit.defineTerminalTool(definition),
  ...offered(definition),
});
