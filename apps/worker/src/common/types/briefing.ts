import type {
  AssistantDirectory,
  AssistantStore,
  BriefingFacts,
  CalendarDay,
  CalendarReader,
  Clock,
  JobQueue,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';

export interface Briefing {
  /** The display name of who is briefed. */
  person: string;
  assistant: { name: string; emailAddress: string | null };
  /** Their local day, YYYY-MM-DD. */
  localDate: string;
  /** Their calendar that day, or 'failed' when it couldn't be read. */
  calendar: CalendarDay | 'failed';
  facts: BriefingFacts;
}

export interface BriefingDeps {
  assistants: AssistantStore;
  read: MemoryReader;
  /** Members' own calendars. Null when calendars aren't set up. */
  calendar: CalendarReader | null;
  clock: Clock;
  /** Eara's address, so it isn't listed among the people at a meeting. */
  assistantAddress: string | null;
}

export interface BriefingQueueDeps {
  directory: AssistantDirectory;
  jobs: JobQueue;
  clock: Clock;
}

export interface BriefingHandlerDeps extends BriefingDeps {
  directory: AssistantDirectory;
  send(chatId: string, text: string): Promise<unknown>;
}
