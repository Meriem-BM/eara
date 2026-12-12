import type { MeetingContext, MeetingRecord } from '@eara/core';

// What Eara keeps at hand during one meeting: the talk so far, and the records loaded
// through the room's scope when it joined. It lives in this process only and is
// dropped when the meeting ends; memory ingests the meeting whole afterwards.

export interface Line {
  speaker: string;
  text: string;
  at: Date;
}

export function createWorkingMemory(context: MeetingContext) {
  const lines: Line[] = [];
  let records: MeetingRecord[] = [...context.records];

  return {
    addLine: (line: Line): void => {
      lines.push(line);
    },

    recentLines: (sinceMs: number, now: Date): Line[] =>
      lines.filter((line) => now.getTime() - line.at.getTime() <= sinceMs),

    /** What is loaded now: its names go to the transcriber. */
    records: (): readonly MeetingRecord[] => records,

    /** Someone joined who may not see some of these: they go before Eara speaks again. */
    keepOnly: (visibleRecordIds: ReadonlySet<string>): void => {
      records = records.filter((item) => visibleRecordIds.has(item.record.id));
    },

    /** A fresh load for the room as it is now. */
    replace: (next: MeetingContext): void => {
      records = [...next.records];
    },
  };
}

export type WorkingMemory = ReturnType<typeof createWorkingMemory>;
