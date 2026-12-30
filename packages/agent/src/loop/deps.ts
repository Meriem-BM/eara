import type {
  AgentLog,
  AgentOperations,
  CalendarBooking,
  CalendarReader,
  ChatModel,
  Clock,
  ConfirmationReader,
  GithubReader,
  GithubWriter,
  Ids,
  InjectionCheck,
  MeetingJoiner,
  TeammateMessages,
  Telemetry,
  WebSearch,
} from '@eara/core';
import type { MemoryEditor, MemoryReader } from '@eara/memory';
import type { FollowUpModels } from '../follow-up/types/follow-up.ts';
import type { MayAsk, MayLookUp } from '../limits.ts';
import type { DataAccess, Tool } from '../tools/types/tool.ts';

/** Everything the agent needs from outside. Each app passes these in. */
export interface AgentDeps {
  model: ChatModel;
  clock: Clock;
  /** Uses every tool in the registry when left out. */
  tools?: readonly Tool[];
  reader: MemoryReader;
  /** Corrects and forgets memories. Left out where memory can't be changed. */
  editor?: MemoryEditor;
  /** Manages how long data is kept, exports and members. Left out where that isn't possible. */
  data?: DataAccess;
  /** Reads members' calendars. Left out when calendars aren't set up. */
  calendar?: CalendarReader;
  /** Books meetings. Left out when calendars aren't set up. */
  booking?: CalendarBooking;
  /** Joins a meeting from its link. Left out when meetings aren't set up. */
  meetings?: MeetingJoiner;
  /** Searches the web and reads pages. Left out when it isn't set up. */
  web?: WebSearch;
  /** Stops a company that used the web too often today. No limit when left out. */
  mayLookUp?: MayLookUp;
  /** Reads members' GitHub. Left out when it isn't set up. */
  github?: GithubReader;
  /** Changes members' GitHub after their yes. Left out where it can't be changed. */
  githubChanges?: GithubWriter;
  /** Writes to teammates for someone in a meeting. Left out everywhere else. */
  teammates?: TeammateMessages;
  /** Writes the follow-up to a call with someone from outside. Left out where it isn't offered. */
  followUps?: FollowUpModels;
  log: AgentLog;
  /** Keeps track of every change, from proposal to result. */
  operations: AgentOperations;
  ids: Ids;
  /** Stops people who asked too many questions. No limits when left out. */
  mayAsk?: MayAsk;
  /** Receives finished runs, for monitoring. */
  telemetry?: Pick<Telemetry, 'recordRun'>;
  /** Reads short replies the known phrases don't cover. Without it, only those phrases count. */
  replies?: ConfirmationReader;
  /** Finds hidden orders in any language. Without it, only the patterns are used. */
  instructions?: InjectionCheck;
  /** The first wait before trying a read again. Tests set it to 0. */
  retryDelayMs?: number;
}
