import type { PromptedModel } from '@eara/llm';
import { tagged } from '../../common/utils/tagged.ts';
import { ChecksWire, GradeWire, MatchWire } from '../schemas/memory.ts';
import type {
  Judge,
  LabelToMatch,
  MeetingToCheck,
  RecordToCheck,
  RecordToMatch,
} from '../types/memory.ts';
import { askAgain } from '../utils/ask-again.ts';

// The judge of memory: it grades answers, matches records to hand labels, and checks records
// against their meeting.

export function createJudge({
  grader,
  matcher,
  memory,
}: {
  grader: PromptedModel;
  matcher: PromptedModel;
  memory: PromptedModel;
}): Judge {
  return {
    version: grader.version,
    recallVersion: matcher.version,
    memoryVersion: memory.version,
    gradeAnswer: async (input) => {
      const { question, reference, answer, citations, shown } = input;
      const message = tagged({ question, reference, answer, citations, shown });
      const grade = await askAgain(grader, message, GradeWire);
      const given = new Set(citations.map(({ index }) => index));
      return {
        ...grade,
        citations: grade.citations.filter(({ index }) => given.has(index)),
      };
    },
    matchLabels: async (labels, records) => {
      const wire = await askAgain(matcher, matchingMessage(labels, records), MatchWire);
      return labels.map((label) => {
        const indexes = wire.matches
          .filter((match) => match.labelId === label.id)
          .flatMap((match) => match.recordIndexes);
        const ids = indexes.flatMap((index) => records[index]?.id ?? []);
        return { labelId: label.id, recordIds: [...new Set(ids)] };
      });
    },
    checkRecords: async (meeting, records) => {
      const wire = await askAgain(memory, checkingMessage(meeting, records), ChecksWire);
      return records.flatMap(({ id }, position) => {
        const found = wire.records.find(({ index }) => index === position);
        if (found === undefined) return [];
        const { index: _, ...check } = found;
        return [{ recordId: id, ...check }];
      });
    },
  };
}

const matchingMessage = (labels: readonly LabelToMatch[], records: readonly RecordToMatch[]) =>
  tagged({
    labels,
    records: records.map(({ kind, content }, index) => ({ index, kind, content })),
  });

const checkingMessage = (
  { title, startedAt, attendees, turns }: MeetingToCheck,
  records: readonly RecordToCheck[],
) =>
  tagged({
    meeting: {
      title,
      date: dayOf(startedAt),
      people: attendees.map(({ name }) => name),
      lines: turns.map(({ speaker, text }) => ({ speaker, text })),
    },
    records: records.map(({ kind, person, content }, index) => ({ index, kind, person, content })),
  });

/** "Tuesday, 2026-12-29", in UTC. */
const dayOf = (startedAt: string): string => {
  const date = new Date(startedAt);
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  return `${weekday}, ${date.toISOString().slice(0, 10)}`;
};
