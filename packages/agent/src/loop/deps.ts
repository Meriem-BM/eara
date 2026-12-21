import type {
  AgentLog,
  AgentOperations,
  CalendarBooking,
  CalendarReader,
  ChatModel,
  Clock,
  Ids,
  InstructionCheck,
  ReplyReader,
  Telemetry,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { Tool } from '../tools/definition.ts';

/** Everything a run is built from: the composition root hands these in. */
export interface AgentDeps {
  model: ChatModel;
  clock: Clock;
  /** The tools on offer; the registry's when left out. */
  tools?: readonly Tool[];
  reader: MemoryReader;
  /** Members' own calendars; left out when calendars aren't set up. */
  calendar?: CalendarReader;
  /** Booking on them; left out when calendars aren't set up. */
  booking?: CalendarBooking;
  log: AgentLog;
  /** What the agent changes outside Eara: each change proposed, decided, run once. */
  operations: AgentOperations;
  ids: Ids;
  /** Where finished runs are watched from; left out when nothing watches. */
  telemetry?: Telemetry;
  /** Short replies the word lists don't know, in any language; left out, only they count. */
  replies?: ReplyReader;
  /** Orders hidden in what tools read, in any language; left out, only the patterns look. */
  instructions?: InstructionCheck;
  /** The first wait before a read is tried again; tests set 0. */
  retryDelayMs?: number;
}
