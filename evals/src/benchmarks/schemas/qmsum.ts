import { z } from 'zod';
import { Text } from '../../common/schemas/text.ts';
import type { MeetingKind } from '../constants/qmsum.ts';

export const MeetingLine = z.object({
  meeting_transcripts: z.array(z.object({ speaker: Text, content: z.string() })),
  specific_query_list: z.array(z.object({ query: Text, answer: Text })),
});
export type RecordedMeeting = z.infer<typeof MeetingLine> & { kind: MeetingKind };

export const ClosedBookReply = z.object({ found: z.boolean(), answer: z.string() });
