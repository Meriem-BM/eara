import type { TranscriptInput } from '@eara/core';
import { type FernwayPerson, stableUuid } from '@eara/db/seed';
import { z } from 'zod';
import type { Company } from './company.ts';
import { readPublicFile } from './download.ts';
import type { Dataset } from './load.ts';
import type { EvalQuestion } from './questions.ts';
import { sampleOf } from './sample.ts';

// QMSum (https://github.com/Yale-LILY/QMSum, MIT): real recorded meetings, with questions and
// answers written by its authors. Two teammates share the meetings between them, and each question
// is asked twice: by the one who was there, and by the one who wasn't and must learn nothing.

const REVISION = '83d7768c1f2b4dfeb091385d3dc7e239b8e5bb7e';
const SOURCE = `https://raw.githubusercontent.com/Yale-LILY/QMSum/${REVISION}/data`;

const KINDS = ['Academic', 'Committee', 'Product'] as const;
type Kind = (typeof KINDS)[number];
/** What we call a meeting of each kind: the data has no titles. */
const TITLES: Record<Kind, string> = {
  Academic: 'Research group',
  Committee: 'Committee hearing',
  Product: 'Product design',
};

const Meeting = z.object({
  meeting_transcripts: z.array(z.object({ speaker: z.string().min(1), content: z.string() })),
  specific_query_list: z.array(z.object({ query: z.string().min(1), answer: z.string().min(1) })),
});
export type RecordedMeeting = z.infer<typeof Meeting> & { kind: Kind };

/** The first so many of its test meetings, as many of each kind as possible. */
export async function loadQmSum(count: number): Promise<RecordedMeeting[]> {
  const meetings = await Promise.all(
    KINDS.map(async (kind) =>
      meetingsIn(
        await readPublicFile('qmsum', `${kind}.jsonl`, `${SOURCE}/${kind}/jsonl/test.jsonl`),
        kind,
      ),
    ),
  );
  return sampleOf(meetings.flat(), count, ({ kind }) => kind);
}

export const meetingsIn = (jsonl: string, kind: Kind): RecordedMeeting[] =>
  jsonl
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => ({ ...Meeting.parse(JSON.parse(line)), kind }));

const teammate = (name: string, role: FernwayPerson['role']): FernwayPerson => ({
  name,
  displayName: name,
  email: `${name.toLowerCase().replace(' ', '.')}@qmsum.test`,
  role,
});
/** They take turns: one was in the first meeting, the other in the second, and so on. */
const TEAM = [teammate('Robin Vale', 'owner'), teammate('Alex Moreau', 'member')] as const;

/** The tag of a question asked by the one who wasn't there. */
export const NOT_THERE = 'not there';

const QUESTIONS_PER_MEETING = 4;
/** The data has no dates and no times, so the meetings are a week apart. */
const FIRST_DAY = Date.UTC(2026, 0, 5, 9);
const WEEK_MS = 7 * 24 * 60 * 60 * 1_000;
const LINE_MS = 5_000;

/** The meetings as the runner takes them: a company of two, and what each of them may know. */
export function companyOf(recorded: readonly RecordedMeeting[]): {
  company: Pick<Company, 'workspace' | 'askDay' | 'people'>;
  dataset: Dataset;
} {
  const all = recorded.map((meeting, index) => {
    const [there, notThere] = index % 2 === 0 ? TEAM : ([TEAM[1], TEAM[0]] as const);
    const transcript = transcriptOf(meeting, index, there);
    return { transcript, questions: questionsOn(meeting, transcript, { there, notThere }) };
  });
  return {
    company: {
      workspace: { id: stableUuid('workspace:qmsum'), name: 'QMSum' },
      askDay: new Date(FIRST_DAY + recorded.length * WEEK_MS).toISOString(),
      people: [...TEAM],
    },
    dataset: {
      meetings: all.map(({ transcript }) => transcript),
      labels: new Map(),
      questions: all.flatMap(({ questions }) => questions),
    },
  };
}

function transcriptOf(
  { kind, meeting_transcripts: lines }: RecordedMeeting,
  index: number,
  there: FernwayPerson,
): TranscriptInput {
  const said = lines
    .map(({ speaker, content }) => ({ speaker: speaker.trim(), text: wordsOf(content) }))
    .filter(({ text }) => text !== '');
  const speakers = [...new Set(said.map(({ speaker }) => speaker))];
  return {
    externalId: `qmsum-${index + 1}`,
    title: `${TITLES[kind]} ${index + 1}`,
    startedAt: new Date(FIRST_DAY + index * WEEK_MS).toISOString(),
    attendees: [
      { name: there.displayName, email: there.email },
      ...speakers.map((name) => ({ name })),
    ],
    turns: said.map((line, at) => ({
      ...line,
      startMs: at * LINE_MS,
      endMs: (at + 1) * LINE_MS,
    })),
  };
}

/** Without the transcribers' notes, like {vocalsound} and {disfmarker}. */
const wordsOf = (content: string) =>
  content
    .replace(/\{\w+\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function questionsOn(
  { kind, specific_query_list: written }: RecordedMeeting,
  { externalId, title }: TranscriptInput,
  { there, notThere }: { there: FernwayPerson; notThere: FernwayPerson },
): EvalQuestion[] {
  return spread(written, QUESTIONS_PER_MEETING).flatMap(({ query, answer }, index) => {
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

/** So many of them, evenly over the list: the first ones are all about how the meeting began. */
function spread<T>(items: readonly T[], count: number): T[] {
  const taken = Math.min(count, items.length);
  return Array.from({ length: taken }, (_, index) =>
    Math.floor((index * items.length) / taken),
  ).flatMap((at) => items.slice(at, at + 1));
}
