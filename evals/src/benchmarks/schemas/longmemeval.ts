import { z } from 'zod';
import { Text } from '../../common/schemas/text.ts';

const ChatTurn = z.object({ role: z.enum(['user', 'assistant']), content: z.string() });

export const LongMemItem = z.object({
  question_id: Text,
  question_type: Text,
  question: Text,
  answer: z.union([z.string(), z.number()]).transform(String),
  question_date: z.string(),
  haystack_dates: z.array(z.string()),
  haystack_sessions: z.array(z.array(ChatTurn)),
});
export type LongMemItem = z.infer<typeof LongMemItem>;
