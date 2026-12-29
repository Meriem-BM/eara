import type { TranscriptInput } from '@eara/core';
import { type FernwayPerson, stableUuid } from '@eara/db/seed';
import { spreadOf } from '../../common/utils/sample.ts';
import type { AskedCompany } from '../../company/company.ts';
import type { Dataset } from '../../company/dataset.ts';
import type { EvalQuestion } from '../../company/questions.ts';
import type { MeetingKind, RecordedMeeting } from './source.ts';

// QMSum's meetings as Eara takes them: a company of two, who share the meetings between them. Each
// question is asked twice: by the one who was there, and by the one who wasn't and must learn
// nothing.

const ROBIN: FernwayPerson = {
  name: 'Robin Vale',
  displayName: 'Robin Vale',
  email: 'robin.vale@qmsum.test',
  role: 'owner',
};
const ALEX: FernwayPerson = {
  name: 'Alex Moreau',
  displayName: 'Alex Moreau',
  email: 'alex.moreau@qmsum.test',
  role: 'member',
};

/** What we call a meeting of each kind: the data has no titles. */
const TITLES: Record<MeetingKind, string> = {
  Academic: 'Research group',
  Committee: 'Committee hearing',
  Product: 'Product design',
};

/** The tag of a question asked by the one who wasn't there. */
export const NOT_THERE = 'not there';

const QUESTIONS_PER_MEETING = 4;

/** The data has no dates and no times, so the meetings are a week apart. */
const FIRST_DAY = Date.UTC(2026, 0, 5, 9);
const WEEK_MS = 7 * 24 * 60 * 60 * 1_000;
const LINE_MS = 5_000;

export function companyOf(recorded: readonly RecordedMeeting[]): {
  company: AskedCompany;
  dataset: Dataset;
} {
  const meetings: TranscriptInput[] = [];
  const questions: EvalQuestion[] = [];
  for (const [index, meeting] of recorded.entries()) {
    // They take turns: Robin was in the first meeting, Alex in the second, and so on.
    const [there, notThere] = index % 2 === 0 ? [ROBIN, ALEX] : [ALEX, ROBIN];
    const transcript = transcriptOf(meeting, index, there);
    meetings.push(transcript);
    questions.push(...questionsOn(meeting, transcript, there, notThere));
  }
  return {
    company: {
      workspace: { id: stableUuid('workspace:qmsum'), name: 'QMSum' },
      askDay: weekAfterFirst(recorded.length),
      people: [ROBIN, ALEX],
    },
    dataset: { meetings, labels: new Map(), questions },
  };
}

function transcriptOf(
  { kind, meeting_transcripts: transcript }: RecordedMeeting,
  index: number,
  there: FernwayPerson,
): TranscriptInput {
  const lines = transcript
    .map(({ speaker, content }) => ({ speaker: speaker.trim(), text: spokenWords(content) }))
    .filter(({ text }) => text !== '');
  const speakers = [...new Set(lines.map(({ speaker }) => speaker))];
  return {
    externalId: `qmsum-${index + 1}`,
    title: `${TITLES[kind]} ${index + 1}`,
    startedAt: weekAfterFirst(index),
    attendees: [
      { name: there.displayName, email: there.email },
      ...speakers.map((name) => ({ name })),
    ],
    turns: lines.map((line, at) => ({
      ...line,
      startMs: at * LINE_MS,
      endMs: (at + 1) * LINE_MS,
    })),
  };
}

function questionsOn(
  { kind, specific_query_list: written }: RecordedMeeting,
  { externalId, title }: TranscriptInput,
  there: FernwayPerson,
  notThere: FernwayPerson,
): EvalQuestion[] {
  // Not just the first ones: they are all about how the meeting began.
  return spreadOf(written, QUESTIONS_PER_MEETING).flatMap(({ query, answer }, index) => {
    const id = `${externalId}-${index + 1}`;
    // Its authors had the meeting in front of them. Eara has to be told which one.
    const question = `About the meeting "${title}": ${query.trim()}`;
    const nothing = { answerIncludes: [], evidence: [] };
    return [
      {
        id,
        askedBy: there.name,
        question,
        expected: { ...nothing, citeThreads: [externalId], abstain: false, reference: answer },
        tags: [TITLES[kind].toLowerCase()],
      },
      {
        id: `${id}-not-there`,
        askedBy: notThere.name,
        question,
        expected: { ...nothing, citeThreads: [], abstain: true },
        tags: [NOT_THERE],
      },
    ];
  });
}

/** Without the transcribers' notes, like {vocalsound} and {disfmarker}. */
const spokenWords = (content: string) =>
  content
    .replace(/\{\w+\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const weekAfterFirst = (week: number) => new Date(FIRST_DAY + week * WEEK_MS).toISOString();
