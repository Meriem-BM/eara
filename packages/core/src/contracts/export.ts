import type { ChannelKind } from '../domain/conversation/threads.ts';
import type { RecordKind } from '../domain/memory/records.ts';

/** A piece of a conversation, as it is given back to someone. */
export interface ExportedWords {
  title: string | null;
  channel: ChannelKind;
  at: Date;
  text: string;
}

/** One person's own data: what nobody else at the company sees, and what they said. */
export interface PersonalExport {
  remembered: { kind: RecordKind; content: string; since: Date; current: boolean }[];
  conversations: ExportedWords[];
  /** Their own words in conversations others were in, never what the others said. */
  saidToOthers: ExportedWords[];
}
