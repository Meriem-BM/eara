import { z } from 'zod';
import { Text } from '../../common/schemas/text.ts';

export const GroupMessage = z.object({
  msg_node: Text,
  content: Text,
  author: Text,
  role: z.string(),
  /** With no time zone. Read as UTC. */
  timestamp: z.iso.datetime({ local: true }),
  reply_to: z.string().nullable(),
  phase_name: z.string(),
  topic: z.string(),
});
export type GroupMessage = z.infer<typeof GroupMessage>;

export const QuestionLine = z.object({
  id: Text,
  question: Text,
  answer: Text,
  asking_user_id: Text,
});
export type GroupQuestion = z.infer<typeof QuestionLine> & { type: string };

export const KeywordReply = z.object({ reasoning: z.string(), final: z.string() });
