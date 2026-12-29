import { z } from 'zod';
import { Text } from '../../common/types/text.ts';
import { readPublicFile } from '../../common/utils/download.ts';
import { parseJsonLines } from '../../common/utils/json.ts';
import { sampleOf } from '../../common/utils/sample.ts';

// QMSum (https://github.com/Yale-LILY/QMSum, MIT): real recorded meetings, with questions and
// answers written by its authors.

const REVISION = '83d7768c1f2b4dfeb091385d3dc7e239b8e5bb7e';
const SOURCE = `https://raw.githubusercontent.com/Yale-LILY/QMSum/${REVISION}/data`;

const KINDS = ['Academic', 'Committee', 'Product'] as const;
export type MeetingKind = (typeof KINDS)[number];

const Meeting = z.object({
  meeting_transcripts: z.array(z.object({ speaker: Text, content: z.string() })),
  specific_query_list: z.array(z.object({ query: Text, answer: Text })),
});
export type RecordedMeeting = z.infer<typeof Meeting> & { kind: MeetingKind };

/** The first so many of its test meetings, as many of each kind as possible. */
export async function loadQmSum(count: number): Promise<RecordedMeeting[]> {
  const meetings = await Promise.all(KINDS.map(loadKind));
  return sampleOf(meetings.flat(), count, ({ kind }) => kind);
}

async function loadKind(kind: MeetingKind): Promise<RecordedMeeting[]> {
  const url = `${SOURCE}/${kind}/jsonl/test.jsonl`;
  return meetingsIn(await readPublicFile('qmsum', `${kind}.jsonl`, url), kind);
}

export const meetingsIn = (jsonl: string, kind: MeetingKind): RecordedMeeting[] =>
  parseJsonLines(jsonl, Meeting).map((meeting) => ({ ...meeting, kind }));
