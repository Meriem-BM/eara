import type { MeetingContext, MeetingRecord } from '@eara/core';

// What Eara keeps at hand during one meeting: the talk so far, and the records loaded
// through the room's scope when it joined. It lives in this process only and is
// dropped when the meeting ends; memory ingests the meeting whole afterwards.

export interface Line {
  speaker: string;
  text: string;
  at: Date;
}

export function createNotes(context: MeetingContext) {
  const lines: Line[] = [];
  let records: MeetingRecord[] = [...context.records];

  return {
    addLine: (line: Line): void => {
      lines.push(line);
    },

    recentLines: (sinceMs: number, now: Date): Line[] =>
      lines.filter((line) => now.getTime() - line.at.getTime() <= sinceMs),

    records: (): readonly MeetingRecord[] => records,

    keepOnly: (visibleRecordIds: ReadonlySet<string>): void => {
      records = records.filter((item) => visibleRecordIds.has(item.record.id));
    },

    replace: (next: MeetingContext): void => {
      records = [...next.records];
    },
  };
}
