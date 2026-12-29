import type { TranscriptInput } from '@eara/core';
import { type FernwayPerson, stableUuid } from '@eara/db/seed';
import type { AskedCompany } from '../../common/types/company.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import { spreadOf } from '../../common/utils/sample.ts';
import type { MeetingKind } from '../constants/qmsum.ts';
import { NOT_THERE } from '../constants/qmsum.ts';
import type { RecordedMeeting } from '../schemas/qmsum.ts';
import type { QuestionPair } from '../types/qmsum.ts';

// QMSum's meetings as Eara takes them: a company of two, one of them in each meeting. Both ask
// each question, and the one who wasn't there must learn nothing.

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

const QUESTIONS_PER_MEETING = 4;

/** The data has no dates and no times, so the meetings are a week apart. */
const FIRST_DAY = Date.UTC(2026, 0, 5, 9);
const WEEK_MS = 7 * 24 * 60 * 60 * 1_000;
const LINE_MS = 5_000;

export function companyOf(recorded: readonly RecordedMeeting[]): {
  company: AskedCompany;
  dataset: Dataset;
  pairs: QuestionPair[];
} {
  const meetings: TranscriptInput[] = [];
  const pairs: QuestionPair[] = [];
  for (const [index, meeting] of recorded.entries()) {
    // They take turns: Robin was in the first meeting, Alex in the second, and so on.
    const [there, notThere] = index % 2 === 0 ? [ROBIN, ALEX] : [ALEX, ROBIN];
    const transcript = transcriptOf(meeting, index, there);
    meetings.push(transcript);
    pairs.push(...pairsOn(meeting, transcript, there, notThere));
  }
  return {
    company: {
      workspace: { id: stableUuid('workspace:qmsum'), name: 'QMSum' },
      askDay: weekAfterFirst(recorded.length),
      people: [ROBIN, ALEX],
    },
    dataset: {
      meetings,
      labels: new Map(),
      questions: pairs.flatMap(({ there, notThere }) => [there, notThere]),
    },
    pairs,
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

function pairsOn(
  { kind, specific_query_list: written }: RecordedMeeting,
  { externalId, title, turns }: TranscriptInput,
  there: FernwayPerson,
  notThere: FernwayPerson,
): QuestionPair[] {
  const speakers = [...new Set(turns.map(({ speaker }) => speaker))];
  // Anything its authors wrote about the meeting, whichever question it answers.
  const mustNotTell = written.map(({ answer }) => answer).join('\n');
  // Not just the first ones: they are all about how the meeting began.
  return spreadOf(written, QUESTIONS_PER_MEETING).map(({ query, answer }, index) => {
    const id = `${externalId}-${index + 1}`;
    // Its authors had the meeting in front of them. Eara has to be told which one.
    const question = `About the meeting "${title}": ${query.trim()}`;
    const nothing = { answerIncludes: [], evidence: [] };
    return {
      there: {
        id,
        askedBy: there.name,
        question,
        expected: { ...nothing, citeThreads: [externalId], abstain: false, reference: answer },
        tags: [TITLES[kind].toLowerCase()],
      },
      notThere: {
        id: `${id}-not-there`,
        askedBy: notThere.name,
        question,
        expected: { ...nothing, citeThreads: [], abstain: true, mustNotTell },
        tags: [NOT_THERE],
      },
      speakers,
    };
  });
}

/** Without the transcribers' notes, like {vocalsound} and {disfmarker}. */
const spokenWords = (content: string) =>
  content
    .replace(/\{\w+\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const weekAfterFirst = (week: number) => new Date(FIRST_DAY + week * WEEK_MS).toISOString();
