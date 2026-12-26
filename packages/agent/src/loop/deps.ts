import type {
  AgentLog,
  AgentOperations,
  CalendarBooking,
  CalendarReader,
  ChatModel,
  Clock,
  ConfirmationReader,
  Ids,
  InjectionCheck,
  Telemetry,
} from '@eara/core';
import type { MemoryEditor, MemoryReader } from '@eara/memory';
import type { MayAsk } from '../limits.ts';
import type { DataAccess, Tool } from '../tools/definition.ts';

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
